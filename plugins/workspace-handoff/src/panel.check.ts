import { defineCheck } from 'orca/testing'

export default defineCheck({
  offline: {
    requests: { 'handoff.hosts': { ok: true, value: [{ value: 'local', label: 'Dieser Mac' }] } }
  },
  connected: {
    requests: {
      'handoff.hosts': {
        ok: true,
        value: [
          { value: 'local', label: 'Dieser Mac' },
          { value: 'server', label: 'Buildserver' }
        ]
      }
    }
  },
  missing: {
    requests: { 'handoff.hosts': { ok: false, error: 'Orca-Client fehlt. Installation prüfen.' } }
  }
})
