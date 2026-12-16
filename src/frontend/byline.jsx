/**
 * Popup behind the Confluence byline badge: which engineering changes
 * affect this page, and which sections still need updating right now.
 */
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Box, Button, Em, Inline, Lozenge, SectionMessage, Select, Spinner, Stack, Strong, Text, xcss } from '@forge/react';
import { invoke } from '@forge/bridge';

const STATUS = {
  stale: { label: 'Outdated', appearance: 'removed' },
  review: { label: 'Check', appearance: 'moved' },
  'up-to-date': { label: 'Up to date', appearance: 'success' },
  skipped: { label: 'Not needed', appearance: 'default' },
};

const quote = xcss({ backgroundColor: 'color.background.neutral', borderRadius: 'border.radius', padding: 'space.100' });

const App = () => {
  const [data, setData] = useState(null);
  const [skipping, setSkipping] = useState(null);
  const [busy, setBusy] = useState(false);
  const decide = async (ecoKey, reason) => {
    setBusy(true);
    setSkipping(null);
    try {
      setData(await invoke('setOwnerSkip', { ecoKey, reason }));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    invoke('getPageChanges', {}).then(setData).catch((e) => setData({ changes: [], error: e.message }));
  }, []);

  if (!data) return <Spinner label="Checking this page" />;
  if (data.error) {
    return (
      <SectionMessage appearance="error">
        <Text>{data.error}</Text>
      </SectionMessage>
    );
  }
  if (!data.changes.length) return <Text>No engineering changes affect this page.</Text>;

  return (
    <Stack space="space.200">
      {data.changes.map((change) => {
        const status = STATUS[change.status] || STATUS.review;
        return (
          <Stack key={change.ecoKey} space="space.100">
            <Inline space="space.100" alignBlock="center">
              <Lozenge appearance={status.appearance}>{status.label}</Lozenge>
              <Text>
                <Strong>{change.ecoKey}</Strong> {change.summary}
              </Text>
            </Inline>
            {change.status !== 'skipped' && change.sections.map((s) => (
              <Stack key={`${change.ecoKey}-${s.where}`} space="space.050">
                <Text size="small">
                  <Strong>{s.where}</Strong>
                </Text>
                <Box xcss={quote}>
                  <Text>{s.text}</Text>
                </Box>
                {s.suggestion && (
                  <Text size="small">
                    <Em>Suggested:</Em> {s.suggestion}
                  </Text>
                )}
              </Stack>
            ))}
            {change.status === 'up-to-date' && <Text size="small">This page already matches the change.</Text>}
            {change.status === 'skipped' && (
              <Inline space="space.100" alignBlock="center">
                <Text size="small">
                  {`Marked as not needed: ${(data.skipReasons || []).find((r) => r.value === change.skipped?.reason)?.label || change.skipped?.reason}.`}
                </Text>
                {change.skipped?.source === 'page-owner' && (
                  <Button appearance="subtle" isDisabled={busy} onClick={() => decide(change.ecoKey, null)}>
                    Undo
                  </Button>
                )}
              </Inline>
            )}
            {(change.status === 'stale' || change.status === 'review') && skipping !== change.ecoKey && (
              <Button isDisabled={busy} onClick={() => setSkipping(change.ecoKey)}>
                Not needed for this page
              </Button>
            )}
            {skipping === change.ecoKey && (
              <Inline space="space.100" alignBlock="center">
                <Box xcss={xcss({ width: '260px' })}>
                  <Select
                    placeholder="Why is no update needed?"
                    options={data.skipReasons || []}
                    onChange={(option) => option && decide(change.ecoKey, option.value)}
                  />
                </Box>
                <Button appearance="subtle" onClick={() => setSkipping(null)}>
                  Cancel
                </Button>
              </Inline>
            )}
          </Stack>
        );
      })}
      <Text size="small">Edit the page to apply the change; the badge re-checks the current version.</Text>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
