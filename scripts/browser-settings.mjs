export async function openAdvanced(page) {
  const button = page.getByRole('button', { name: '進階設定', exact: true });
  if (await button.count()) await button.click();
}
export async function applySettings(page) {
  const button = page.getByRole('button', { name: '套用並開始新一輪', exact: true });
  if (await button.count() && await button.isEnabled()) await button.click();
}
export async function openSightOptions(page, name = '練習設定') {
  const toggle = page.getByRole('button', { name, exact: true });
  if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
}
