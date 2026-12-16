/**
 * In-memory Jira + Confluence for end-to-end tests.
 *
 * Implements exactly the REST endpoints Change Ripple calls, with realistic
 * behaviour where it matters: 404 for missing items, version checks on page
 * and property updates (409), assignee validation (400), status categories,
 * content properties, and a crude CQL text search.
 */
export function createFakeSite({ assignable = ['priya', 'marco'] } = {}) {
  const people = { assignable };
  const state = {
    user: 'priya',
    spaces: [],
    pages: [],
    properties: [], // { id, pageId, key, value, version }
    projects: [],
    issues: [],
    links: [],
    calls: [],
    seq: 100,
  };
  const id = () => String(++state.seq);

  const text = (node) =>
    !node ? '' : node.type === 'text' ? node.text || '' : (node.content || []).map(text).join(' ');
  const squash = (v) => String(v).toLowerCase().replace(/[\s\-]/g, '');

  const res = (status, body) => ({
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
  });

  const pageView = (p) => ({
    id: p.id,
    title: p.title,
    spaceId: p.spaceId,
    ownerId: p.ownerId,
    version: { number: p.version },
    _links: { base: 'https://fake.atlassian.net/wiki', webui: `/spaces/${p.spaceKey}/pages/${p.id}` },
  });

  const issueView = (i) => ({
    key: i.key,
    fields: {
      summary: i.summary,
      description: i.description,
      labels: i.labels,
      status: { name: i.status, statusCategory: { key: i.category } },
      assignee: i.assignee ? { accountId: i.assignee } : null,
    },
  });

  function confluence(method, url, body) {
    const p = url.pathname;
    const q = url.searchParams;
    let m;
    if (p === '/wiki/api/v2/spaces' && method === 'GET') {
      return res(200, { results: state.spaces.filter((s) => s.key === q.get('keys')) });
    }
    if (p === '/wiki/api/v2/spaces' && method === 'POST') {
      const space = { id: id(), key: body.key, name: body.name };
      state.spaces.push(space);
      return res(200, space);
    }
    if ((m = p.match(/^\/wiki\/api\/v2\/spaces\/(\d+)\/pages$/))) {
      return res(200, { results: state.pages.filter((x) => x.spaceId === m[1]).map(pageView) });
    }
    if (p === '/wiki/api/v2/pages' && method === 'GET') {
      return res(200, {
        results: state.pages.filter((x) => x.spaceId === q.get('space-id') && x.title === q.get('title')).map(pageView),
      });
    }
    if (p === '/wiki/api/v2/pages' && method === 'POST') {
      const space = state.spaces.find((s) => s.id === body.spaceId);
      const page = {
        id: id(),
        spaceId: body.spaceId,
        spaceKey: space?.key,
        title: body.title,
        ownerId: state.user,
        version: 1,
        adf: JSON.parse(body.body.value),
      };
      state.pages.push(page);
      return res(200, pageView(page));
    }
    if ((m = p.match(/^\/wiki\/api\/v2\/pages\/(\d+)\/properties$/))) {
      if (!state.pages.some((x) => x.id === m[1])) return res(404, {});
      if (method === 'GET') {
        return res(200, { results: state.properties.filter((x) => x.pageId === m[1] && x.key === q.get('key')).map(propView) });
      }
      if (state.properties.some((x) => x.pageId === m[1] && x.key === body.key)) return res(409, { message: 'exists' });
      const prop = { id: id(), pageId: m[1], key: body.key, value: body.value, version: 1 };
      state.properties.push(prop);
      return res(200, propView(prop));
    }
    if ((m = p.match(/^\/wiki\/api\/v2\/pages\/(\d+)\/properties\/(\d+)$/)) && method === 'PUT') {
      const prop = state.properties.find((x) => x.id === m[2] && x.pageId === m[1]);
      if (!prop) return res(404, {});
      if (body.version?.number !== prop.version + 1) return res(409, { message: 'version conflict' });
      Object.assign(prop, { value: body.value, version: prop.version + 1 });
      return res(200, propView(prop));
    }
    if ((m = p.match(/^\/wiki\/api\/v2\/pages\/(\d+)$/))) {
      const page = state.pages.find((x) => x.id === m[1]);
      if (!page) return res(404, {});
      if (method === 'GET') {
        return res(200, { ...pageView(page), body: { atlas_doc_format: { value: JSON.stringify(page.adf) } } });
      }
      if (method === 'PUT') {
        if (body.version?.number !== page.version + 1) return res(409, { message: 'version conflict' });
        Object.assign(page, { title: body.title, adf: JSON.parse(body.body.value), version: page.version + 1 });
        return res(200, pageView(page));
      }
    }
    if (p === '/wiki/rest/api/search') {
      const phrases = [...String(q.get('cql')).matchAll(/text ~ "((?:\\"|[^"])*)"/g)].map((x) => x[1].replace(/\\"/g, '').trim());
      const first = phrases[0];
      const hits = state.pages.filter((x) => first && squash(`${x.title} ${text(x.adf)}`).includes(squash(first)));
      state.calls.push({ cql: q.get('cql'), hits: hits.length });
      return res(200, { results: hits.map((x) => ({ content: { id: x.id, type: 'page' } })) });
    }
    return res(501, { message: `fake confluence: ${method} ${p} not implemented` });
  }

  const propView = (x) => ({ id: x.id, key: x.key, value: x.value, version: { number: x.version } });

  function jira(method, url, body) {
    const p = url.pathname;
    let m;
    if ((m = p.match(/^\/rest\/api\/3\/project\/([A-Z]+)$/))) {
      const project = state.projects.find((x) => x.key === m[1]);
      return project ? res(200, project) : res(404, {});
    }
    if (p === '/rest/api/3/project' && method === 'POST') {
      state.projects.push({ key: body.key, name: body.name, lead: body.leadAccountId, counter: 0 });
      return res(201, { key: body.key });
    }
    if (p === '/rest/api/3/search/jql') {
      let issues = state.issues;
      const keys = body.jql.match(/key in \(([^)]*)\)/);
      if (keys) issues = issues.filter((i) => keys[1].split(',').map((k) => k.trim()).includes(i.key));
      const label = body.jql.match(/labels = "([^"]+)"/);
      if (label) issues = issues.filter((i) => i.labels.includes(label[1]));
      const project = body.jql.match(/project = ([A-Z]+)/);
      if (project) issues = issues.filter((i) => i.key.startsWith(`${project[1]}-`));
      return res(200, { issues: issues.map(issueView) });
    }
    if (p === '/rest/api/3/issue' && method === 'POST') {
      const project = state.projects.find((x) => x.key === body.fields.project.key);
      if (!project) return res(400, { errors: { project: 'not found' } });
      const assignee = body.fields.assignee?.accountId;
      if (assignee && !people.assignable.includes(assignee)) return res(400, { errors: { assignee: 'cannot be assigned' } });
      const issue = {
        key: `${project.key}-${++project.counter}`,
        summary: body.fields.summary,
        description: body.fields.description,
        labels: body.fields.labels || [],
        status: 'To Do',
        category: 'new',
        assignee,
      };
      state.issues.push(issue);
      return res(201, { key: issue.key });
    }
    if ((m = p.match(/^\/rest\/api\/3\/issue\/([A-Z]+-\d+)$/))) {
      const issue = state.issues.find((i) => i.key === m[1]);
      if (!issue) return res(404, {});
      if (method === 'GET') return res(200, issueView(issue));
      if (method === 'PUT') {
        if (body.fields.description) issue.description = body.fields.description;
        return res(204);
      }
    }
    if (p === '/rest/api/3/issueLink' && method === 'POST') {
      state.links.push({ from: body.inwardIssue.key, to: body.outwardIssue.key, type: body.type.name });
      return res(201);
    }
    return res(501, { message: `fake jira: ${method} ${p} not implemented` });
  }

  function handle(product, path, options = {}) {
    const url = new URL(String(path), 'https://fake.atlassian.net');
    const body = options.body ? JSON.parse(options.body) : undefined;
    return Promise.resolve(product === 'jira' ? jira(options.method || 'GET', url, body) : confluence(options.method || 'GET', url, body));
  }

  // Helpers for tests: act as a user, edit a page, move an issue to done.
  return {
    state,
    people,
    handle,
    as(user) {
      state.user = user;
    },
    page: (title) => state.pages.find((x) => x.title === title),
    editPageText(title, from, to) {
      const page = state.pages.find((x) => x.title === title);
      page.adf = JSON.parse(JSON.stringify(page.adf).split(from).join(to));
      page.version += 1;
    },
    complete(key) {
      const issue = state.issues.find((i) => i.key === key);
      Object.assign(issue, { status: 'Done', category: 'done' });
    },
    property: (pageId, key) => state.properties.find((x) => x.pageId === pageId && x.key === key)?.value,
  };
}

/** Same encoding as @forge/api's route tag: interpolated values are URI-encoded. */
export function route(strings, ...values) {
  return strings.reduce((acc, s, i) => acc + s + (i < values.length ? encodeURIComponent(values[i]) : ''), '');
}

/** In-memory @forge/kvs. */
export function createFakeKvs() {
  const store = new Map();
  return {
    store,
    kvs: {
      get: async (k) => (store.has(k) ? structuredClone(store.get(k)) : undefined),
      set: async (k, v) => void store.set(k, structuredClone(v)),
      delete: async (k) => void store.delete(k),
    },
  };
}
