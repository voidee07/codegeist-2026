/**
 * Change Ripple home page (Jira → Apps → Change Ripple).
 */
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Button, Heading, Inline, Link, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import { invoke } from '@forge/bridge';

const App = () => {
  const [home, setHome] = useState(null);
  const [busy, setBusy] = useState(null);
  const [result, setResult] = useState(null);

  const refreshHome = () => invoke('getHome', {}).then(setHome);
  useEffect(() => {
    refreshHome();
  }, []);

  const load = async (profile, refresh) => {
    setBusy(`${profile}${refresh ? '-refresh' : ''}`);
    setResult(null);
    try {
      setResult(await invoke('loadDemo', { profile, refresh }));
      await refreshHome();
    } finally {
      setBusy(null);
    }
  };

  if (!home) return <Spinner label="Loading" />;

  return (
    <Stack space="space.300">
      <Text>
        Change Ripple finds the SOPs, work instructions and checklists that an engineering change makes stale, down to
        the exact step or table row, and holds the release until they are updated.
      </Text>

      <Stack space="space.100">
        <Heading as="h3" size="small">
          1. Load a demo plant
        </Heading>
        <Text>Each demo is a separate plant: a Confluence space of SOPs plus engineering changes in the Jira project ECO.</Text>
        {home.profiles.map((p) => (
          <Inline key={p.value} space="space.100" alignBlock="center">
            <Button appearance="primary" isDisabled={Boolean(busy)} onClick={() => load(p.value, false)}>
              {`Load: ${p.label}`}
            </Button>
            <Button isDisabled={Boolean(busy)} onClick={() => load(p.value, true)}>
              Refresh pages
            </Button>
            {busy?.startsWith(p.value) && <Spinner size="small" label="Working" />}
          </Inline>
        ))}
        {result && (
          <SectionMessage appearance={result.status === 'ok' ? 'success' : 'error'}>
            <Text>
              {result.status === 'ok'
                ? `Created ${result.created.length}, refreshed ${result.refreshed?.length || 0}, already present ${result.alreadyPresent.length}. ${result.note}`
                : result.message}
            </Text>
          </SectionMessage>
        )}
      </Stack>

      <Stack space="space.100">
        <Heading as="h3" size="small">
          2. Open a change
        </Heading>
        {home.changes.length === 0 && <Text>No demo changes yet. Load a demo plant first.</Text>}
        {home.changes.map((c) => (
          <Text key={c.key}>
            <Link href={`/browse/${c.key}`}>{c.key}</Link> {`${c.summary} (${c.status})`}
          </Text>
        ))}
        <Text>
          On the work item, click the Change Ripple app icon to open the panel: Include or Skip findings, then create
          revision tasks. Or ask the Change Ripple agent in Rovo: "What does ECO-1 make stale?"
        </Text>
      </Stack>

      <Stack space="space.100">
        <Heading as="h3" size="small">
          3. Optional: release gate
        </Heading>
        <Text>
          Project settings → Workflows → edit the ECO workflow → transition to Done → Validators → add "Change Ripple
          release gate". The change cannot be released until its revision tasks are closed and the pages state the new value.
        </Text>
      </Stack>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
