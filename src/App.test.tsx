import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import App from './App.tsx'

afterEach(() => vi.restoreAllMocks())

async function addEntry(text: string) {
  await userEvent.type(screen.getByRole('textbox', { name: 'New entry' }), text)
  await userEvent.click(screen.getByRole('button', { name: 'Add' }))
}

test('adds an entry and clears the field', async () => {
  render(<App />)
  await addEntry('  Ran 5 km ')

  expect(screen.getByRole('listitem')).toHaveTextContent('Ran 5 km')
  expect(screen.getByRole('textbox', { name: 'New entry' })).toHaveValue('')
})

test('does not add a blank entry', async () => {
  render(<App />)
  await userEvent.type(screen.getByRole('textbox', { name: 'New entry' }), '   {Enter}')

  expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled()
  expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
})

test('keeps entries after a reload, newest first', async () => {
  const { unmount } = render(<App />)
  await addEntry('First')
  await addEntry('Second')
  unmount()
  render(<App />)

  const items = screen.getAllByRole('listitem')
  expect(items).toHaveLength(2)
  expect(items[0]).toHaveTextContent('Second')
  expect(items[1]).toHaveTextContent('First')
})

test('deletes an entry and brings it back with undo', async () => {
  render(<App />)
  await addEntry('Coffee')
  await userEvent.click(screen.getByRole('button', { name: 'Delete Coffee' }))
  expect(screen.queryByText('Coffee')).not.toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
  expect(screen.getByText('Coffee')).toBeInTheDocument()
})

test('starts empty when the saved data is damaged', () => {
  localStorage.setItem('tracker.entries', '{not json')
  render(<App />)

  expect(screen.getByText(/Nothing here yet/)).toBeInTheDocument()
})

test('says so when the browser cannot save', async () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError')
  })
  render(<App />)
  await addEntry('Coffee')

  expect(screen.getByRole('alert')).toHaveTextContent('could not save')
})
