import { roundMoney } from './utils.js';

const n = (value) => Number(value || 0);

export function calculateJobFinancials(input, settings, technicians) {
  const invoiceTotal = n(input.invoice_total);
  const paymentMethod = input.payment_method || 'Card';
  const jobType = input.job_type || 'Sale';
  const partsActual = n(input.parts_cost_actual);
  const partsSold = n(input.parts_cost_sold);
  const tips = n(input.tips);

  const ccFeeRate = input.cc_fee_rate ?? n(settings.cc_fee_rate);
  const computedCcFee = paymentMethod === 'Card' ? roundMoney(invoiceTotal * n(ccFeeRate)) : 0;
  const computedTax = jobType === 'Sale' && invoiceTotal > 0
    ? roundMoney(partsSold * n(settings.parts_tax_rate))
    : 0;
  const computedWarranty = jobType === 'Sale' && invoiceTotal > 0
    ? roundMoney(settings.warranty_per_sale)
    : 0;

  const manual = Boolean(input.manual_calculation);
  const ccFee = manual && input.cc_fee !== undefined ? n(input.cc_fee) : computedCcFee;
  const taxCollected = manual && input.tax_collected !== undefined ? n(input.tax_collected) : computedTax;
  const warrantyCollected = manual && input.warranty_collected !== undefined
    ? n(input.warranty_collected)
    : computedWarranty;
  const computedNetProfit = roundMoney(invoiceTotal - ccFee - partsActual);
  const netProfit = manual && input.net_profit !== undefined ? n(input.net_profit) : computedNetProfit;

  const primary = technicians.find((tech) => tech.id === Number(input.primary_tech_id));
  const owners = technicians.filter((tech) => tech.role === 'owner' && tech.active !== 0);
  const primaryIsOwner = primary?.role === 'owner';
  const baseAfterTaxWarranty = roundMoney(netProfit - taxCollected - warrantyCollected);
  const saleBase = n(settings.company_sale_base);
  const preventNegative = Boolean(settings.prevent_negative_payouts);
  const payoutMap = new Map(technicians.map((tech) => [tech.id, 0]));

  let companyBudget = 0;

  if (netProfit > 0 && primary) {
    if (jobType === 'Sale') {
      const companyBase = Math.min(saleBase, baseAfterTaxWarranty);
      companyBudget = roundMoney(companyBase + taxCollected + warrantyCollected);

      if (primaryIsOwner) {
        const distributable = roundMoney(baseAfterTaxWarranty - saleBase);
        const primaryRate = n(settings.owner_primary_sale_rate);
        const otherRate = roundMoney(1 - primaryRate);
        payoutMap.set(primary.id, roundMoney(distributable * primaryRate + tips));
        const otherOwners = owners.filter((owner) => owner.id !== primary.id);
        if (otherOwners.length > 0) {
          const perOwner = roundMoney((distributable * otherRate) / otherOwners.length);
          for (const owner of otherOwners) payoutMap.set(owner.id, perOwner);
        }
      } else {
        const fieldRate = n(settings.field_tech_sale_rate);
        payoutMap.set(primary.id, roundMoney(baseAfterTaxWarranty * fieldRate + tips));
        const ownersPool = roundMoney(baseAfterTaxWarranty * (1 - fieldRate) - saleBase);
        if (owners.length > 0) {
          const perOwner = roundMoney(ownersPool / owners.length);
          for (const owner of owners) payoutMap.set(owner.id, perOwner);
        }
      }
    } else {
      if (primaryIsOwner) {
        companyBudget = roundMoney(netProfit);
        payoutMap.set(primary.id, roundMoney(tips));
      } else {
        const serviceRate = n(settings.field_tech_service_rate);
        companyBudget = roundMoney(netProfit * (1 - serviceRate));
        payoutMap.set(primary.id, roundMoney(netProfit * serviceRate + tips));
      }
    }
  }

  if (manual && input.company_budget !== undefined) companyBudget = n(input.company_budget);

  let payouts = technicians.map((tech) => ({
    technician_id: tech.id,
    technician_name: tech.name,
    amount: roundMoney(payoutMap.get(tech.id) || 0),
  }));

  if (input.payout_overrides && typeof input.payout_overrides === 'object') {
    payouts = payouts.map((payout) => {
      const override = input.payout_overrides[payout.technician_id]
        ?? input.payout_overrides[payout.technician_name];
      return override === undefined ? payout : { ...payout, amount: n(override) };
    });
  }

  if (preventNegative) {
    payouts = payouts.map((payout) => ({ ...payout, amount: Math.max(0, payout.amount) }));
  }

  return {
    invoice_total: roundMoney(invoiceTotal),
    cc_fee_rate: n(ccFeeRate),
    cc_fee: roundMoney(ccFee),
    parts_cost_actual: roundMoney(partsActual),
    parts_cost_sold: roundMoney(partsSold),
    tax_collected: roundMoney(taxCollected),
    warranty_collected: roundMoney(warrantyCollected),
    net_profit: roundMoney(netProfit),
    tips: roundMoney(tips),
    company_budget: roundMoney(companyBudget),
    payouts,
  };
}
