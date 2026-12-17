/**
 * Change Ripple issue panel (UI Kit).
 *
 * Shows which Confluence pages the engineering change makes stale, lets the
 * engineer Include or Skip each finding (with a reason), and creates one
 * revision task per page to update.
 */
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  ButtonGroup,
  Heading,
  Em,
  Inline,
  Link,
  Lozenge,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Strong,
  Tag,
  TagGroup,
  Text,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const BUCKET = {
  stale: { label: 'Stale', appearance: 'removed' },
  review: { label: 'Needs review', appearance: 'moved' },
  mention: { label: 'Mentions', appearance: 'default' },
  'up-to-date': { label: 'Up to date', appearance: 'success' },
};

const card = xcss({
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius',
  padding: 'space.150',
});

const quote = xcss({
  backgroundColor: 'color.background.neutral',
  borderRadius: 'border.radius',
  padding: 'space.100',
});

function Finding({ finding, reasons, busy, onDecide }) {
  const [skipping, setSkipping] = useState(false);
  const bucket = BUCKET[finding.bucket] || BUCKET.mention;
  const reasonLabel = reasons.find((r) => r.value === finding.reason)?.label;

  return (
    <Stack space="space.075">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Lozenge appearance={bucket.appearance}>{bucket.label}</Lozenge>
        <Text>
          <Strong>{finding.where}</Strong>
        </Text>
        {finding.decision === 'include' && <Lozenge appearance="inprogress">Included</Lozenge>}
        {finding.decision === 'skip' && <Lozenge>{finding.skippedBy === 'page-owner' ? 'Skipped by page owner' : 'Skipped'}</Lozenge>}
      </Inline>
      {finding.decision === 'skip' && (
        <Text>
          <Em>Reason:</Em> {reasonLabel || finding.reason}
        </Text>
      )}
      <Box xcss={quote}>
        <Text>{finding.currentText}</Text>
      </Box>
      {finding.suggestedText && (
        <Text>
          <Em>Suggested:</Em> {finding.suggestedText}
        </Text>
      )}
      {finding.aiCheck && (
        <Text size="small">
          <Em>{`AI check (advice only): ${finding.aiCheck.verdict === 'likely-stale' ? 'likely states the old value' : 'likely fine'}. ${finding.aiCheck.reason}`}</Em>
        </Text>
      )}
      <TagGroup>
        {(finding.chips || []).map((chip) => (
          <Tag key={chip} text={chip} />
        ))}
      </TagGroup>
      {finding.actionable && !skipping && (
        <ButtonGroup label="Decision">
          <Button
            appearance={finding.decision === 'include' ? 'primary' : 'default'}
            isDisabled={busy}
            onClick={() => onDecide(finding.id, 'include')}
          >
            Include
          </Button>
          <Button
            appearance={finding.decision === 'skip' ? 'primary' : 'default'}
            isDisabled={busy}
            onClick={() => setSkipping(true)}
          >
            Skip
          </Button>
        </ButtonGroup>
      )}
      {skipping && (
        <Inline space="space.100" alignBlock="center">
          <Box xcss={xcss({ width: '280px' })}>
            <Select
              placeholder="Why skip this?"
              options={reasons}
              onChange={(option) => {
                setSkipping(false);
                if (option) onDecide(finding.id, 'skip', option.value);
              }}
            />
          </Box>
          <Button appearance="subtle" onClick={() => setSkipping(false)}>
            Cancel
          </Button>
        </Inline>
      )}
    </Stack>
  );
}

function PageCard({ page, reasons, busy, onDecide }) {
  const bucket = BUCKET[page.status] || BUCKET.mention;
  return (
    <Box xcss={card}>
      <Stack space="space.150">
        <Inline spread="space-between" alignBlock="center" shouldWrap>
          <Inline space="space.100" alignBlock="center">
            <Lozenge appearance={bucket.appearance} isBold>
              {bucket.label}
            </Lozenge>
            {page.url ? <Link href={page.url}>{page.title}</Link> : <Text>{page.title}</Text>}
          </Inline>
          {page.task && (
            <Lozenge appearance={page.task.done ? 'success' : 'inprogress'}>
              {`${page.task.key} ${page.task.done ? 'done' : 'open'}`}
            </Lozenge>
          )}
        </Inline>
        {page.findings.map((finding) => (
          <Finding key={finding.id} finding={finding} reasons={reasons} busy={busy} onDecide={onDecide} />
        ))}
      </Stack>
    </Box>
  );
}

function Readiness({ readiness }) {
  if (readiness.ready) {
    return (
      <SectionMessage appearance="success" title="Ready to release">
        <Text>Every affected page has been decided and updated.</Text>
      </SectionMessage>
    );
  }
  const parts = [];
  if (readiness.pending) parts.push(`${readiness.pending} finding(s) need a decision`);
  if (readiness.tasksMissing) parts.push(`${readiness.tasksMissing} page(s) have no revision task yet`);
  const open = readiness.tasksCreated - readiness.tasksDone;
  if (open) parts.push(`${open} revision task(s) still open`);
  return (
    <SectionMessage appearance="warning" title="Not ready to release">
      <Text>{parts.join(' · ')}</Text>
    </SectionMessage>
  );
}

const App = () => {
  const [view, setView] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const run = async (name, payload) => {
    setBusy(true);
    setNotice(null);
    try {
      const result = await invoke(name, payload);
      setView(result);
      return result;
    } catch (error) {
      setNotice({ appearance: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    run('getReview', {});
  }, []);

  if (!view) return <Spinner label="Checking documents" />;

  if (view.status !== 'ok') {
    return (
      <Stack space="space.100">
        <SectionMessage appearance={view.status === 'error' ? 'error' : 'information'}>
          <Text>{view.message || 'Nothing to analyse on this work item.'}</Text>
        </SectionMessage>
        <Button isDisabled={busy} onClick={() => run('getReview', { refresh: true })}>
          Analyse again
        </Button>
      </Stack>
    );
  }

  const actionablePages = (view.pages || []).filter((p) => p.findings.some((f) => f.actionable));
  const infoPages = (view.pages || []).filter((p) => !p.findings.some((f) => f.actionable));
  const canCreate = view.readiness.tasksMissing > 0;

  const onDecide = (findingId, decision, reason) => run('setDecision', { findingId, decision, reason });
  const onCreate = async () => {
    const result = await run('createRevisionTasks', {});
    if (result?.created) {
      setNotice({
        appearance: result.failed?.length ? 'warning' : 'success',
        text: `Created ${result.created.length} revision task(s)${result.created.length ? `: ${result.created.join(', ')}` : ''}.` +
          (result.failed?.length ? ` Could not create for: ${result.failed.join(', ')}.` : ''),
      });
    }
  };

  return (
    <Stack space="space.200">
      <Stack space="space.050">
        <Text>
          <Strong>Change:</Strong> {view.change.join('; ')}
        </Text>
        <Text size="small">
          {`${view.pagesScanned} page(s) scanned · analysed ${new Date(view.analyzedAt).toLocaleString()}`}
        </Text>
      </Stack>

      <Readiness readiness={view.readiness} />
      {notice && (
        <SectionMessage appearance={notice.appearance}>
          <Text>{notice.text}</Text>
        </SectionMessage>
      )}

      <Inline space="space.100">
        <Button appearance="primary" isDisabled={busy || !canCreate} onClick={onCreate}>
          {canCreate ? `Create ${view.readiness.tasksMissing} revision task(s)` : 'Revision tasks created'}
        </Button>
        <Button isDisabled={busy} onClick={() => run('getReview', { refresh: true })}>
          Re-analyse
        </Button>
        {busy && <Spinner size="small" label="Working" />}
      </Inline>

      {actionablePages.length === 0 && (
        <SectionMessage appearance="success">
          <Text>No page states the old value for this equipment.</Text>
        </SectionMessage>
      )}
      {actionablePages.map((page) => (
        <PageCard key={page.pageId} page={page} reasons={view.skipReasons} busy={busy} onDecide={onDecide} />
      ))}

      {view.relatedEquipment?.length > 0 && (
        <SectionMessage appearance="discovery" title="Related equipment with the same old value">
          <Stack space="space.050">
            {view.relatedEquipment.map((s) => (
              <Text key={`${s.tag}-${s.parameter}`}>
                {`${s.tag} also uses ${s.parameter} at the old value (${s.seenIn}). Not part of this change: add it to the change table if it should be.`}
              </Text>
            ))}
          </Stack>
        </SectionMessage>
      )}

      {infoPages.length > 0 && (
        <Stack space="space.050">
          <Heading as="h4" size="xsmall">
            For information
          </Heading>
          {infoPages.map((page) => (
            <Text key={page.pageId}>
              {`${BUCKET[page.status]?.label || page.status}: ${page.title}`}
            </Text>
          ))}
        </Stack>
      )}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
