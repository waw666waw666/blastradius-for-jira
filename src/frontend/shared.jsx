import React from 'react';
import { Heading, Inline, Lozenge, SectionMessage, Stack, Text } from '@forge/react';

const LEVEL_APPEARANCE = { High: 'removed', Medium: 'moved', Low: 'inprogress', Clear: 'success' };

export function RiskSummary({ data }) {
  const { graph, risk } = data;
  return (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center">
        <Heading as="h2">Risk {risk.score}/100</Heading>
        <Lozenge appearance={LEVEL_APPEARANCE[risk.level] || 'default'}>{risk.level}</Lozenge>
        {data.demo ? <Lozenge appearance="new">Demo data</Lozenge> : null}
      </Inline>
      <Text>
        {graph.nodes.length} connected item(s), {graph.edges.length} link(s).{' '}
        {Object.entries(graph.counts).map(([k, v]) => `${v} ${k}`).join(' · ')}
        {graph.truncated.nodes ? ` · ${graph.truncated.nodes} more truncated (closest-first cap)` : ''}
      </Text>
      {graph.people.length ? (
        <Text>People touched: {graph.people.map((p) => `${p.name} (${p.touches})`).join(', ')}</Text>
      ) : null}
      {risk.findings.length === 0 ? (
        <SectionMessage appearance="success" title="Clear">
          <Text>No risk rules fired for this change.</Text>
        </SectionMessage>
      ) : risk.findings.map((f, i) => (
        <SectionMessage key={`${f.rule}-${i}`}
          appearance={f.points >= 18 ? 'error' : f.points >= 10 ? 'warning' : 'info'}
          title={`${f.label} (+${f.points})`}>
          <Text>{f.nodeTitle}: {f.evidence}</Text>
          <Text>Fix: {f.recommendation}</Text>
        </SectionMessage>
      ))}
      <Heading as="h3">Connected items</Heading>
      {graph.nodes.map((n) => (
        <Inline key={n.id} space="space.100" alignBlock="center">
          <Lozenge>{n.kind}</Lozenge>
          <Text>
            {n.restricted ? 'Restricted item (title withheld)' : `${n.title} — ${n.status || ''}`}
            {n.assignee ? ` · ${n.assignee}` : ''}
            {n.updatedAt ? ` · updated ${String(n.updatedAt).slice(0, 10)}` : ''}
            {` · via ${n.source || 'jira'}`}
          </Text>
        </Inline>
      ))}
      <Text>Every point traces to a named rule above. No LLM, no black-box score.</Text>
    </Stack>
  );
}
