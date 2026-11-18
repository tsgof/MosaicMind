// Fixed-palette material checks own this isolated setting. The image-theme suite
// separately exercises auto color; production defaults and paint stay unchanged.
export async function disableAppearanceAutoColor(page) {
  const toggle = page.getByRole('checkbox', { name: '根据图片自动配色', exact: true });
  if (await toggle.isChecked()) { await toggle.focus(); await page.keyboard.press('Space'); }
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-image-theme')
    && !document.querySelector('.markdown-document [data-theme-foreground]'));
}
