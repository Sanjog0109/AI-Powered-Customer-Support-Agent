import { expect, test } from '@playwright/test';

test.describe('CommerceCare end-to-end journeys', () => {
  test('customer login, ticket chat, refund confirmation, and staff approval flow', async ({ page }) => {
    await page.goto('/login');

    await page.getByLabel('Email').fill('ananya.sharma@demo.commercecare.local');
    await page.getByLabel('Password').fill('DemoCustomer!2026');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(/\/app/);
    await expect(page.getByText(/Welcome back, Ananya/i)).toBeVisible();

    // Navigate to create ticket
    await page.getByRole('link', { name: /Create a support ticket/i }).click();
    await page.getByLabel('Subject').fill('E2E ANC headphones static');
    await page.getByLabel('Category').selectOption('RETURN_REFUND');
    await page.getByLabel('Description').fill('Headphones have static in left ear cup.');
    await page.getByRole('button', { name: 'Create ticket' }).click();

    await expect(page).toHaveURL(/\/app\/tickets\//);

    // Missing order ID -> AI clarifies
    await page.getByLabel('Message support assistant').fill('Can I get a refund?');
    await page.getByRole('button', { name: 'Send message' }).click();
    await expect(page.getByText(/order number/i)).toBeVisible();

    // Provide high-value order ORD-2026-1002 -> quote card appears -> confirm -> PENDING_REVIEW
    await page.getByLabel('Message support assistant').fill('Please refund ₹8499 for ORD-2026-1002');
    await page.getByRole('button', { name: 'Send message' }).click();
    await expect(page.getByRole('button', { name: 'Confirm refund request' })).toBeVisible();
    await page.getByRole('button', { name: 'Confirm refund request' }).click();
    await expect(page.getByText(/Submitted for human staff review/i)).toBeVisible();

    // Sign out and sign in as staff
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByLabel('Email').fill('priya.nair@staff.commercecare.local');
    await page.getByLabel('Password').fill('DemoStaff!2026');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(/\/staff/);
    await page.getByRole('link', { name: 'Escalation queue' }).first().click();
    await expect(page.getByText(/8,499\.00/)).toBeVisible();
  });
});
