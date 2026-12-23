import { defineCheck } from 'orca/testing'

export default defineCheck({
  offline: {
    requests: {
      'handoff.history': { ok: true, value: [] },
      'handoff.hosts': { ok: true, value: [{ value: 'local', label: 'Dieser Mac' }] }
    }
  },
  connected: {
    requests: {
      'handoff.history': { ok: true, value: [] },
      'handoff.hosts': {
        ok: true,
        value: [
          { value: 'local', label: 'Dieser Mac' },
          { value: 'server', label: 'Buildserver' }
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
            project: 'Kartei',
            title: 'Plugin Studio und Vorschau',
            host: 'Linux',
            workspace: 'handoff-2728ce88',
            next: { from: 'server', to: 'local', chat: 'example', repo: 'main' },
            state: 'working',
            destination: 'Dieser Mac',
            reminder: 'pending',
            route: [
              { host: 'Dieser Mac', workspace: 'studio', at: Date.now() - 620000 },
              { host: 'Linux', workspace: 'handoff-2728ce88', at: Date.now() - 510000 }
            ]
          },
          {
            id: 'second',
            project: 'Orca Plugins',
            title: 'Host Monitor',
            host: 'Dieser Mac',
            workspace: 'handoff-f1dc6cde',
            next: { from: 'local', to: 'server', chat: 'chat', repo: 'plugins' },
            state: 'ready',
            destination: 'Linux',
            reminder: 'off',
            route: [
              { host: 'Linux', workspace: 'monitor', at: Date.now() - 1820000 },
              { host: 'Dieser Mac', workspace: 'handoff-f1dc6cde', at: Date.now() - 1510000 }
            ]
          }
        ]
      },
      'handoff.hosts': {
        ok: true,
        value: [
          { value: 'local', label: 'Dieser Mac' },
          { value: 'server', label: 'Linux' }
        ]
      }
    }
  },
  missing: {
    requests: {
      'handoff.history': { ok: true, value: [] },
      'handoff.hosts': { ok: false, error: 'Orca-Client fehlt. Installation prüfen.' }
    }
  }
})
