import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button, Heading, Inline, SectionMessage, Spinner, Stack, Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { RiskSummary } from './shared.jsx';

const App = () => {
  const [demo, setDemo] = useState(null);
  const [seed, setSeed] = useState(null);
  const [bench, setBench] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState(null);
  useEffect(() => {
    invoke('getDemo').then(setDemo).catch((e) => setError(e.message || String(e)));
  }, []);
  const run = (label, fn, set) => async () => {
    setBusy(label); setError(null);
    try { set(await fn()); } catch (e) { setError(e.message || String(e)); }
    setBusy('');
  };
  return (
    <Stack space="space.300">
      <Heading as="h1">BlastRadius for Jira</Heading>
      <Text>
        Before you change an issue, see what it touches: linked issues, Confluence
        decision pages, pull requests, incidents, and people — plus which decision
        basis has gone stale. Deterministic rules, evidence for every point.
      </Text>
      {error ? (
        <SectionMessage appearance="error" title="Something failed"><Text>{error}</Text></SectionMessage>
      ) : null}
      <Inline space="space.100">
        <Button appearance="primary" isDisabled={!!busy}
          onClick={run('seed', () => invoke('seedDemoData'), setSeed)}>
          {busy === 'seed' ? 'Seeding…' : 'Seed demo data into my first project'}
        </Button>
        <Button isDisabled={!!busy}
          onClick={run('bench', () => invoke('runBenchmark'), setBench)}>
          {busy === 'bench' ? 'Running…' : 'Run scale benchmark (500 / 2,000 / 10,000)'}
        </Button>
      </Inline>
      {seed ? (
        <SectionMessage appearance="success" title="Seed data">
          <Text>{seed.message}</Text>
          {(seed.warnings || []).map((w) => <Text key={w}>Warning: {w}</Text>)}
        </SectionMessage>
      ) : null}
      {bench ? (
        <Stack space="space.100">
          <Heading as="h2">Benchmark (synthetic graphs, full pipeline)</Heading>
          {bench.results.map((r) => (
            <Text key={r.inputNodes}>
              {r.inputNodes.toLocaleString()} nodes / {r.inputEdges.toLocaleString()} edges →{' '}
              score {r.score}, {r.findings} findings, {r.elapsedMs} ms. {r.panelCap}
            </Text>
          ))}
        </Stack>
      ) : null}
      <Heading as="h2">Live demo preview (synthetic)</Heading>
      {demo ? <RiskSummary data={demo} /> : <Spinner label="Loading demo" />}
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
