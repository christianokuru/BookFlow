/** Plain-text content of an email. The renderer escapes everything, so callers never build HTML. */
export interface EmailContent {
  /** Inbox preview line. */
  preview: string
  brand: { name: string, logoUrl?: string | null }
  heading: string
  paragraphs: string[]
  /** Highlighted box for something the reader must not miss. */
  notice?: string
  details?: { label: string, value: string }[]
  button: { label: string, url: string }
  /** Free text written by the business, line breaks kept. */
  note?: { title: string, text: string }
  contact?: { address?: string | null, phone?: string | null, email?: string | null }
  footer: string
}

const COLORS = { page: '#f3f4f8', card: '#ffffff', text: '#1f2333', muted: '#5d6479', border: '#e4e6ef', accent: '#6d28d9', noticeBg: '#fff7e6', noticeText: '#7a4a00' }
const FONT = `font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }
export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ENTITIES[char]!)
const multiline = (value: string) => escapeHtml(value).replace(/\r?\n/g, '<br>')

/** For headers and other single-line fields: no control, line break or invisible direction characters. */
export const singleLine = (value: string, max = 200) =>
  value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max)

/**
 * Names are typed by whoever fills in a public form and the address may belong to someone else.
 * Anything that could become a link in the greeting is dropped.
 */
export function greeting(name: string): string {
  const clean = singleLine(name)
  return !clean || clean.length > 60 || /[/:@]|\.\p{L}{2}/u.test(clean) ? 'Hello,' : `Hi ${clean},`
}

/** `"Ada Beauty via BookFlow" <bookings@…>`: the business name on the platform's verified address. */
export function fromAddress(configured: string, businessName: string): string {
  const address = /<([^<>]+)>\s*$/.exec(configured)?.[1] ?? configured.trim()
  const name = singleLine(businessName.replace(/["\\<>@,;:()[\]]/g, ' '), 80)
  return `"${name ? `${name} via BookFlow` : 'BookFlow'}" <${address}>`
}

function contactLines(contact: EmailContent['contact']): { text: string, url?: string }[] {
  if (!contact) return []
  return [
    ...(contact.address ? [{ text: contact.address }] : []),
    ...(contact.phone ? [{ text: contact.phone, url: `tel:${contact.phone.replace(/[^+\d]/g, '')}` }] : []),
    ...(contact.email ? [{ text: contact.email, url: `mailto:${contact.email}` }] : [])
  ]
}

const row = (html: string, padding = '0 32px 20px') => `<tr><td class="cell" style="padding:${padding}">${html}</td></tr>`

function detailsTable(details: NonNullable<EmailContent['details']>): string {
  const lines = details.map(({ label, value }, index) => {
    const border = index ? `border-top:1px solid ${COLORS.border};` : ''
    return `<tr>
<td valign="top" width="34%" style="${border}padding:12px 12px 12px 16px;color:${COLORS.muted};font-size:14px;line-height:20px">${escapeHtml(label)}</td>
<td valign="top" style="${border}padding:12px 16px 12px 0;font-size:14px;line-height:20px;font-weight:600;word-break:break-word">${multiline(value)}</td>
</tr>`
  }).join('')
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${COLORS.border};border-radius:12px;border-collapse:separate">${lines}</table>`
}

function renderHtml(content: EmailContent, subject: string): string {
  const { brand, button, note } = content
  const logo = brand.logoUrl
    ? `<td width="44" style="padding-right:12px"><img src="${escapeHtml(brand.logoUrl)}" width="44" height="44" alt="" style="display:block;width:44px;height:44px;border-radius:10px;object-fit:cover"></td>`
    : ''
  const contact = contactLines(content.contact)
    .map(({ text, url }) => url ? `<a href="${escapeHtml(url)}" style="color:${COLORS.muted}">${escapeHtml(text)}</a>` : escapeHtml(text))
    .join('<br>')

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(subject)}</title>
<style>@media (max-width:480px){.cell{padding-left:20px!important;padding-right:20px!important}.button{display:block!important;text-align:center}}</style>
</head>
<body style="margin:0;padding:0;background:${COLORS.page}">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${escapeHtml(content.preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.page}">
<tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${COLORS.card};border:1px solid ${COLORS.border};border-radius:16px;border-collapse:separate;${FONT};color:${COLORS.text}">
${row(`<table role="presentation" cellpadding="0" cellspacing="0"><tr>${logo}<td style="font-size:17px;line-height:24px;font-weight:700">${escapeHtml(brand.name)}</td></tr></table>`, '28px 32px 24px')}
${row(`<h1 style="margin:0;font-size:24px;line-height:32px;font-weight:700">${escapeHtml(content.heading)}</h1>`, '0 32px 12px')}
${content.paragraphs.map(text => row(`<p style="margin:0;font-size:16px;line-height:25px">${multiline(text)}</p>`, '0 32px 14px')).join('\n')}
${content.notice ? row(`<div style="background:${COLORS.noticeBg};color:${COLORS.noticeText};border-radius:12px;padding:12px 16px;font-size:14px;line-height:21px">${multiline(content.notice)}</div>`, '4px 32px 20px') : ''}
${content.details?.length ? row(detailsTable(content.details), '6px 32px 24px') : ''}
${row(`<a class="button" href="${escapeHtml(button.url)}" style="display:inline-block;background:${COLORS.accent};color:#ffffff;text-decoration:none;font-size:16px;line-height:24px;font-weight:600;padding:12px 24px;border-radius:10px">${escapeHtml(button.label)}</a>`, '4px 32px 28px')}
${note ? row(`<h2 style="margin:0 0 6px;font-size:15px;line-height:22px;font-weight:700">${escapeHtml(note.title)}</h2><p style="margin:0;font-size:14px;line-height:22px;color:${COLORS.muted};word-break:break-word">${multiline(note.text)}</p>`, '0 32px 24px') : ''}
${contact ? row(`<p style="margin:0;padding-top:20px;border-top:1px solid ${COLORS.border};font-size:14px;line-height:22px;color:${COLORS.muted}"><strong style="color:${COLORS.text}">${escapeHtml(brand.name)}</strong><br>${contact}</p>`, '0 32px 28px') : ''}
</table>
<p style="max-width:520px;margin:20px auto 0;${FONT};font-size:12px;line-height:18px;color:${COLORS.muted}">${escapeHtml(content.footer)}</p>
</td></tr>
</table>
</body>
</html>`
}

function renderText(content: EmailContent): string {
  const { brand, button, note } = content
  const contact = contactLines(content.contact).map(line => line.text)
  return [
    content.heading,
    ...content.paragraphs,
    content.notice,
    content.details?.map(({ label, value }) => `${label}: ${value}`).join('\n'),
    `${button.label}:\n${button.url}`,
    note && `${note.title}\n${note.text}`,
    contact.length ? [brand.name, ...contact].join('\n') : null,
    `--\n${content.footer}`
  ].filter(Boolean).join('\n\n')
}

export const renderEmail = (content: EmailContent, subject: string) => ({
  html: renderHtml(content, subject),
  text: renderText(content)
})
