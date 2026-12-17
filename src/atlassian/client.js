/**
 * Thin wrappers around the Jira and Confluence REST APIs.
 *
 * Every call runs as the user who is talking to the agent (`asUser`), so the
 * app can never read or change anything that user couldn't already see or
 * edit themselves.
 */
import api, { route } from '@forge/api';

/** Raised for any non-2xx response, with enough detail to debug from logs. */
export class ApiError extends Error {
  constructor(product, method, path, status, body) {
    super(`${product} ${method} ${path} failed with ${status}: ${String(body).slice(0, 300)}`);
    this.status = status;
  }
}

async function call(product, method, path, body, as = 'user') {
  const client = as === 'app' ? api.asApp() : api.asUser();
  const request = product === 'jira' ? client.requestJira : client.requestConfluence;
  const response = await request(path, {
    method,
    headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (response.status === 404 && method === 'GET') return null;
  if (!response.ok) {
    throw new ApiError(product, method, path.toString(), response.status, await response.text());
  }
  // Some writes (e.g. issueLink → 201) answer with an empty body.
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

// ---------------------------------------------------------------- Confluence

export const confluence = {
  /** Space by key, or null if it doesn't exist. */
  async getSpace(key) {
    const result = await call('confluence', 'GET', route`/wiki/api/v2/spaces?keys=${key}`);
    return result?.results?.[0] ?? null;
  },

  createSpace(key, name, description) {
    return call('confluence', 'POST', route`/wiki/api/v2/spaces`, {
      key,
      name,
      description: { value: description, representation: 'plain' },
    });
  },

  /** Page in a space by exact title, or null. */
  async findPage(spaceId, title) {
    const result = await call('confluence', 'GET', route`/wiki/api/v2/pages?space-id=${spaceId}&title=${title}`);
    return result?.results?.[0] ?? null;
  },

  /** Every current page in a space (first 250 is plenty for an SOP space demo). */
  async listPages(spaceId) {
    const result = await call('confluence', 'GET', route`/wiki/api/v2/spaces/${spaceId}/pages?limit=250`);
    return result?.results ?? [];
  },

  createPage(spaceId, title, adf) {
    return call('confluence', 'POST', route`/wiki/api/v2/pages`, {
      spaceId,
      status: 'current',
      title,
      body: { representation: 'atlas_doc_format', value: JSON.stringify(adf) },
    });
  },

  /** Page with its body as parsed ADF. */
  async getPage(pageId) {
    const page = await call('confluence', 'GET', route`/wiki/api/v2/pages/${pageId}?body-format=atlas_doc_format`);
    if (!page) return null;
    const raw = page.body?.atlas_doc_format?.value;
    return {
      id: page.id,
      title: page.title,
      spaceId: page.spaceId,
      ownerId: page.ownerId ?? page.authorId,
      version: page.version?.number,
      webui: page._links?.webui,
      url: page._links?.base && page._links?.webui ? `${page._links.base}${page._links.webui}` : null,
      adf: raw ? JSON.parse(raw) : { type: 'doc', content: [] },
    };
  },

  /** New version of a page with an ADF body. */
  updatePage(pageId, title, adf, currentVersion, message) {
    return call('confluence', 'PUT', route`/wiki/api/v2/pages/${pageId}`, {
      id: pageId,
      status: 'current',
      title,
      body: { representation: 'atlas_doc_format', value: JSON.stringify(adf) },
      version: { number: currentVersion + 1, message },
    });
  },

  /** Content property on a page, or null. */
  async getPageProperty(pageId, key) {
    const result = await call('confluence', 'GET', route`/wiki/api/v2/pages/${pageId}/properties?key=${key}`);
    return result?.results?.[0] ?? null;
  },

  /** Create or update a content property on a page. */
  async setPageProperty(pageId, key, value) {
    const existing = await this.getPageProperty(pageId, key);
    if (!existing) return call('confluence', 'POST', route`/wiki/api/v2/pages/${pageId}/properties`, { key, value });
    return call('confluence', 'PUT', route`/wiki/api/v2/pages/${pageId}/properties/${existing.id}`, {
      key,
      value,
      version: { number: (existing.version?.number ?? 1) + 1 },
    });
  },

  /** CQL search returning page ids, e.g. text ~ "FL-208". */
  async searchPageIds(cql, limit = 25) {
    const result = await call('confluence', 'GET', route`/wiki/rest/api/search?cql=${cql}&limit=${limit}`);
    return (result?.results ?? [])
      .map((item) => item.content)
      .filter((content) => content?.type === 'page')
      .map((content) => content.id);
  },
};

// ---------------------------------------------------------------------- Jira

export const jira = {
  getProject(key) {
    return call('jira', 'GET', route`/rest/api/3/project/${key}`);
  },

  createProject({ key, name, description, leadAccountId }) {
    return call('jira', 'POST', route`/rest/api/3/project`, {
      key,
      name,
      description,
      leadAccountId,
      projectTypeKey: 'business',
      projectTemplateKey: 'com.atlassian.jira-core-project-templates:jira-core-simplified-process-control',
    });
  },

  /** Issues matching a JQL query (enhanced search endpoint). */
  async search(jql, fields = ['summary', 'status', 'labels']) {
    const result = await call('jira', 'POST', route`/rest/api/3/search/jql`, { jql, fields, maxResults: 50 });
    return result?.issues ?? [];
  },

  createIssue({ projectKey, summary, descriptionAdf, labels = [], issueType = 'Task', assigneeId }) {
    return call('jira', 'POST', route`/rest/api/3/issue`, {
      fields: {
        project: { key: projectKey },
        issuetype: { name: issueType },
        summary,
        description: descriptionAdf,
        labels,
        ...(assigneeId ? { assignee: { accountId: assigneeId } } : {}),
      },
    });
  },

  /** "Relates" link between two work items. */
  linkIssues(inwardKey, outwardKey, type = 'Relates') {
    return call('jira', 'POST', route`/rest/api/3/issueLink`, {
      type: { name: type },
      inwardIssue: { key: inwardKey },
      outwardIssue: { key: outwardKey },
    });
  },

  /** Status category ("new" | "indeterminate" | "done") of each key. */
  async statusCategories(keys) {
    if (!keys.length) return {};
    const issues = await this.search(`key in (${keys.join(',')})`, ['status']);
    return Object.fromEntries(issues.map((i) => [i.key, i.fields.status?.statusCategory?.key]));
  },

  updateDescription(key, descriptionAdf) {
    return call('jira', 'PUT', route`/rest/api/3/issue/${key}`, { fields: { description: descriptionAdf } });
  },

  getIssue(key) {
    return call('jira', 'GET', route`/rest/api/3/issue/${key}?fields=summary,description,status,labels`);
  },
};

// ------------------------------------------------- Jira as the app (no user)

/** For the workflow validator, which runs without a user session. */
export const confluenceAsApp = {
  /** Page body as the app (the release gate runs without a user). */
  async getPage(pageId) {
    const page = await call('confluence', 'GET', route`/wiki/api/v2/pages/${pageId}?body-format=atlas_doc_format`, undefined, 'app');
    if (!page) return null;
    const raw = page.body?.atlas_doc_format?.value;
    return { id: page.id, title: page.title, adf: raw ? JSON.parse(raw) : { type: 'doc', content: [] } };
  },

  /** A content property's value as the app, or null. */
  async getPagePropertyValue(pageId, key) {
    const result = await call('confluence', 'GET', route`/wiki/api/v2/pages/${pageId}/properties?key=${key}`, undefined, 'app');
    return result?.results?.[0]?.value ?? null;
  },
};

export const jiraAsApp = {
  getIssue(key) {
    return call('jira', 'GET', route`/rest/api/3/issue/${key}?fields=summary,description,labels`, undefined, 'app');
  },

  async statusCategories(keys) {
    if (!keys.length) return {};
    const result = await call('jira', 'POST', route`/rest/api/3/search/jql`, {
      jql: `key in (${keys.join(',')})`,
      fields: ['status'],
      maxResults: 100,
    }, 'app');
    return Object.fromEntries((result?.issues ?? []).map((i) => [i.key, i.fields.status?.statusCategory?.key]));
  },
};
