import test from 'node:test'
import assert from 'node:assert/strict'
import { ipaOf } from '../content/ipa.mjs'
for (const [w, p] of Object.entries({ wind: '/wɪnd/', run: '/rʌn/', bird: '/bɜrd/', mother: '/ˈmʌðər/', banana: '/bəˈnænə/', 'ice cream': '/aɪs krim/', quiet: '/ˈkwaɪət/', zzzq: '' }))
  test(w, () => assert.equal(ipaOf(w), p))
