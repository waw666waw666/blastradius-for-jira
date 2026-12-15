import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Button, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import { invoke } from '@forge/bridge';
import { RiskSummary } from './shared.jsx';

const App = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const load = () => {
    setError(null);
    invoke('getBlastRadius').then(setData).catch((e) => setError(e.message || String(e)));
  };
  useEffect(load, []);
  if (error) return (
    <Stack space="space.100">
      <SectionMessage appearance="error" title="BlastRadius could not load">
        <Text>{error}</Text>
      </SectionMessage>
      <Button onClick={load}>Retry</Button>
    </Stack>
  );
  if (!data) return <Spinner label="Computing blast radius" />;
  return (
    <Stack space="space.200">
      <RiskSummary data={data} />
      <Button onClick={load}>Recompute</Button>
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
