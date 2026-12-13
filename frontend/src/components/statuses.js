export const APP_STATUS = {
  applied: 'Applied',
  under_review: 'Under Review',
  shortlisted: 'Shortlisted',
  interview_scheduled: 'Interview Scheduled',
  selected: 'Selected',
  accepted: 'Accepted',
  rejected: 'Rejected',
}

export const csv = (s) => (s || '').split(',').map(x => x.trim()).filter(Boolean)

const SYMBOLS = { USD: '$', INR: '₹', EUR: '€', GBP: '£' }

export function formatFee(fee, currency = 'USD') {
  if (fee === null || fee === undefined || fee === '') return 'Fee on request'
  const sym = SYMBOLS[currency] || `${currency} `
  return `${sym}${fee}/hr`
}
