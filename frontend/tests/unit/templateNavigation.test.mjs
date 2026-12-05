import test from 'node:test'
import assert from 'node:assert/strict'
import { CREATE_TEMPLATE_VALUE, selectTemplateOption } from '../../src/components/templateNavigation.js'

test('choosing an existing template changes the selection without prompting or navigating', async () => {
  let selected = false
  await selectTemplateOption({ value: '123', onSelect: () => { selected = true },
    confirm: () => assert.fail('unexpected confirmation'), navigate: () => assert.fail('unexpected navigation') })
  assert.equal(selected, true)
})

test('declining Create new leaves the existing form and selection intact', async () => {
  await selectTemplateOption({ value: CREATE_TEMPLATE_VALUE, templateType: 'ntp',
    confirm: async options => {
      assert.equal(options.description, 'Would you like to leave this screen to create a new template?')
      assert.equal(options.confirmLabel, 'Yes')
      assert.equal(options.cancelLabel, 'No')
      return false
    },
    onSelect: () => assert.fail('Create new must not become a saved selection'),
    navigate: () => assert.fail('cancel must not navigate') })
})

test('accepting Create new opens the matching template editor', async () => {
  for (const [templateType, view] of Object.entries({ ntp: 'ntp', preservation: 'preservation_templates', matter: 'case_templates' })) {
    let destination
    await selectTemplateOption({ value: CREATE_TEMPLATE_VALUE, templateType, confirm: async () => true,
      onSelect: () => assert.fail('Create new must not become a saved selection'),
      navigate: path => { destination = path } })
    assert.equal(destination, `/system?section=templates&view=${view}&create=1`)
  }
})
