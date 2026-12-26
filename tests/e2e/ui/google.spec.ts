import type { Page } from '@playwright/test'
import { expect, PHONE, test, visit } from './browser'

test.use(PHONE)

/** Stands in for Google's page. What happens after a successful return is covered by `security-google`. */
async function fakeGoogle(page: Page) {
  const asked: URL[] = []
  await page.route('https://accounts.google.com/**', (route) => {
    const url = new URL(route.request().url())
    asked.push(url)
    const back = new URL(url.searchParams.get('redirect_uri')!)
    back.search = String(new URLSearchParams({ state: url.searchParams.get('state')!, error: 'access_denied' }))
    return route.fulfill({ contentType: 'text/html', body: `<h1>Choose an account</h1><a href="${back.href.replace('&', '&amp;')}">Cancel</a>` })
  })
  return asked
}

for (const path of ['/login', '/register?redirect=%2Finvite%2Fabc']) {
  test(`${path} leads to Google and explains a cancel`, async ({ page, baseURL }) => {
    const asked = await fakeGoogle(page)
    await visit(page, path)
    await page.getByRole('button', { name: 'Continue with Google' }).click()
    await expect(page.getByRole('heading', { name: 'Choose an account' })).toBeVisible()
    expect(asked[0]!.searchParams.get('client_id')).toBe('e2e-client')
    expect(asked[0]!.searchParams.get('redirect_uri')).toBe(`${baseURL}/api/auth/callback/google`)

    await page.getByRole('link', { name: 'Cancel' }).click()
    await expect(page.getByText('You cancelled the Google sign-in.')).toBeVisible()
    const { pathname, searchParams } = new URL(page.url())
    expect(pathname).toBe(path.split('?')[0])
    expect(searchParams.get('redirect')).toBe(path.includes('redirect') ? '/invite/abc' : null)
  })
}
