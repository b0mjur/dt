import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateJobFinancials } from '../server/calculations.js';

const settings = {
  cc_fee_rate: 0.0465,
  company_sale_base: 50,
  parts_tax_rate: 0.0852,
  warranty_per_sale: 9.99,
  field_tech_sale_rate: 0.5,
  owner_primary_sale_rate: 0.65,
  field_tech_service_rate: 0.5,
  prevent_negative_payouts: false,
};
const techs = [
  { id: 1, name: 'Ruslan', role: 'owner', active: 1 },
  { id: 2, name: 'Vitalii', role: 'owner', active: 1 },
  { id: 3, name: 'Oleg', role: 'technician', active: 1 },
  { id: 4, name: 'Dan', role: 'technician', active: 1 },
  { id: 5, name: 'Andrei', role: 'technician', active: 1 },
];
const payout = (result, name) => result.payouts.find((row) => row.technician_name === name)?.amount;

test('field technician card sale follows workbook split', () => {
  const result = calculateJobFinancials({
    primary_tech_id: 3, job_type: 'Sale', payment_method: 'Card',
    invoice_total: 300, parts_cost_actual: 50, parts_cost_sold: 100, tips: 10,
  }, settings, techs);
  assert.equal(result.cc_fee, 13.95);
  assert.equal(result.tax_collected, 8.52);
  assert.equal(result.warranty_collected, 9.99);
  assert.equal(result.net_profit, 236.05);
  assert.equal(result.company_budget, 68.51);
  assert.equal(payout(result, 'Oleg'), 118.77);
  assert.equal(payout(result, 'Ruslan'), 29.39);
  assert.equal(payout(result, 'Vitalii'), 29.39);
});

test('owner cash sale uses 65/35 owner split', () => {
  const result = calculateJobFinancials({
    primary_tech_id: 1, job_type: 'Sale', payment_method: 'Cash',
    invoice_total: 400, parts_cost_actual: 100, parts_cost_sold: 0, tips: 20,
  }, settings, techs);
  assert.equal(result.cc_fee, 0);
  assert.equal(result.net_profit, 300);
  assert.equal(result.company_budget, 59.99);
  assert.equal(payout(result, 'Ruslan'), 176.01);
  assert.equal(payout(result, 'Vitalii'), 84);
});

test('field technician service call splits net profit 50/50', () => {
  const result = calculateJobFinancials({
    primary_tech_id: 4, job_type: 'Service Call', payment_method: 'Card',
    invoice_total: 69, parts_cost_actual: 0, tips: 5,
  }, settings, techs);
  assert.equal(result.cc_fee, 3.21);
  assert.equal(result.net_profit, 65.79);
  assert.equal(result.company_budget, 32.9);
  assert.equal(payout(result, 'Dan'), 37.9);
});

test('owner service call keeps job net profit in company and pays tip', () => {
  const result = calculateJobFinancials({
    primary_tech_id: 2, job_type: 'Service Call', payment_method: 'Cash',
    invoice_total: 69, tips: 7,
  }, settings, techs);
  assert.equal(result.company_budget, 69);
  assert.equal(payout(result, 'Vitalii'), 7);
});

test('manual historical overrides and payout overrides are preserved', () => {
  const result = calculateJobFinancials({
    primary_tech_id: 3, job_type: 'Sale', payment_method: 'Card',
    invoice_total: 200, parts_cost_actual: 20, parts_cost_sold: 100,
    manual_calculation: true, cc_fee: 1, tax_collected: 3, warranty_collected: 0,
    net_profit: 179, company_budget: 53,
    payout_overrides: { Oleg: 80, Ruslan: 23, Vitalii: 23 },
  }, settings, techs);
  assert.equal(result.cc_fee, 1);
  assert.equal(result.tax_collected, 3);
  assert.equal(result.warranty_collected, 0);
  assert.equal(result.net_profit, 179);
  assert.equal(result.company_budget, 53);
  assert.equal(payout(result, 'Oleg'), 80);
  assert.equal(payout(result, 'Ruslan'), 23);
});
