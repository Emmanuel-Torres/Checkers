import { test } from 'vitest'

test('Phase 1 CI failure reporting probe', () => {
  throw new Error('Intentional failure for GitHub Actions validation')
})
