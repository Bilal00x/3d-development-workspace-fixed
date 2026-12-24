import { expect, test, type Page } from '@playwright/test';

/**
 * End-to-end smoke tests: sign-in, scene loading and the upload pipeline.
 * Credentials come from the environment (E2E_EMAIL / E2E_PASSWORD); the tests
 * are skipped when they are not set, so no credentials live in the repository.
 */
const email = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(email!);
  await page.getByLabel('Password').fill(password!);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test.describe('SceneHub workspace', () => {
  test.skip(!email || !password, 'Set E2E_EMAIL and E2E_PASSWORD to run the end-to-end tests');

  test('signs in and loads the dashboard', async ({ page }) => {
    await signIn(page);
    await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible({ timeout: 20_000 });
  });

  test('opens a project and renders the 3D scene viewport', async ({ page }) => {
    await signIn(page);
    await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible();

    const project = page.getByRole('link', { name: /Demo/i }).first();
    test.skip((await project.count()) === 0, 'No demo project for the test user');
    await project.click();
    await expect(page.locator('canvas[aria-label="3D scene viewport"]')).toBeVisible({ timeout: 20_000 });
  });

  test('uploads a file through the asset library', async ({ page }) => {
    await signIn(page);
    await page.goto('/');
    const project = page.getByRole('link', { name: /Demo/i }).first();
    test.skip((await project.count()) === 0, 'No project available for the test user');

    await project.click();
    await page.getByRole('link', { name: 'Asset library' }).click();
    await page.getByRole('button', { name: 'Upload assets' }).click();

    await page.locator('input[type="file"]').first().setInputFiles({
      name: 'unit-test-model.glb',
      mimeType: 'model/gltf-binary',
      buffer: Buffer.from('glTFunit-test-fixture', 'utf8'),
    });
    await expect(page.getByText(/unit-test-model\.glb/)).toBeVisible({ timeout: 20_000 });
  });
});
