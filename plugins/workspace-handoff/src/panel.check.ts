import { defineCheck } from 'orca/testing'

export default defineCheck({
  offline: {
    requests: {
      'handoff.history': { ok: true, value: [] },
      'handoff.hosts': { ok: true, value: [{ value: 'local', label: 'This Mac' }] }
    }
  },
  connected: {
    requests: {
      'handoff.history': { ok: true, value: [] },
      'handoff.hosts': {
        ok: true,
        value: [
          { value: 'local', label: 'This Mac' },
          { value: 'server', label: 'Build server' }
        ]
      }
    }
  },
  history: {
    requests: {
      'handoff.history': {
        ok: true,
        value: [
          {
            id: 'example',
            project: 'Demo project',
            title: 'Plugin Studio and preview',
            host: 'Linux',
            workspace: 'handoff-2728ce88',
            next: { from: 'server', to: 'local', chat: 'example', repo: 'main' },
            state: 'working',
            destination: 'This Mac',
            reminder: 'pending',
            route: [
              { host: 'This Mac', workspace: 'studio', at: Date.now() - 620000 },
              { host: 'Linux', workspace: 'handoff-2728ce88', at: Date.now() - 510000 }
            ]
          },
          {
            id: 'second',
            project: 'Agent Toolkit',
            title: 'Host Monitor',
            host: 'This Mac',
            workspace: 'handoff-f1dc6cde',
            next: { from: 'local', to: 'server', chat: 'chat', repo: 'plugins' },
            state: 'ready',
            destination: 'Linux',
            reminder: 'off',
            route: [
              { host: 'Linux', workspace: 'monitor', at: Date.now() - 1820000 },
              { host: 'This Mac', workspace: 'handoff-f1dc6cde', at: Date.now() - 1510000 }
            ]
          }
        ]
      },
      'handoff.hosts': {
        ok: true,
        value: [
          { value: 'local', label: 'This Mac' },
          { value: 'server', label: 'Linux' }
        ]
      }
    }
  },
  missing: {
    requests: {
      'handoff.history': { ok: true, value: [] },
      'handoff.hosts': { ok: false, error: 'Orca client missing. Check your installation.' }
    }
  }
})
