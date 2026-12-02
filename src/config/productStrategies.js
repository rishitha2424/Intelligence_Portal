/**
 * Mobileum Product Catalog & Strategy Templates for 2027 Planning
 * No real competitor, contact, or internal team names.
 */

export const MOBILEUM_PRODUCT_CATALOG = [
  'Steering of Roaming (SoR)',
  'Roaming Campaign Management',
  'Roaming DNA',
  'RAID 9 – Fraud Management',
  'Revenue & Provisioning Assurance',
  'Signalling Security',
  'Customer Intelligence',
  'eSIM Enablement & Testing',
  'Roaming Hub & IPX',
  'Active Roaming Testing',
  'Managed Services',
  '5G Active Testing'
];

export const PRODUCT_STRATEGY_TEMPLATES = {
  'Steering of Roaming (SoR)':
    'Deploy AI-powered Steering of Roaming in {quarter} to optimize wholesale partner routing and lift outbound roaming margin.',
  'Roaming Campaign Management':
    'Launch targeted pre-trip and in-destination Roaming Campaign Management in {quarter} to convert silent roamers into recurring pack revenue.',
  'Roaming DNA':
    'Roll out DPI-based Roaming DNA analytics in {quarter} to establish end-to-end subscriber QoE visibility across key bilateral corridors.',
  'RAID 9 – Fraud Management':
    'Implement RAID 9 real-time fraud detection in {quarter} to curb OTT bypass, SIM-box, and IRSF revenue leakage.',
  'Revenue & Provisioning Assurance':
    'Automate end-to-end billing and provisioning reconciliation in {quarter} with Revenue & Provisioning Assurance to close leakage gaps.',
  'Signalling Security':
    'Deploy multi-protocol Signalling Security firewall controls in {quarter} across SS7, Diameter, GTP, and 5G interfaces.',
  'Customer Intelligence':
    'Activate Customer Intelligence churn-prediction and segmentation models in {quarter} to defend high-value postpaid ARPU.',
  'eSIM Enablement & Testing':
    'Introduce eSIM Enablement & Testing workflows in {quarter} to streamline digital onboarding and inbound travel eSIM quality.',
  'Roaming Hub & IPX':
    'Expand wholesale reach in {quarter} via Roaming Hub & IPX to accelerate partner onboarding and bilateral traffic monetization.',
  'Active Roaming Testing':
    'Schedule automated Active Roaming Testing probes in {quarter} to benchmark voice, data, and SMS SLA compliance across partner networks.',
  'Managed Services':
    'Transition operational monitoring to Mobileum Managed Services in {quarter} to accelerate deployment velocity and reduce OpEx.',
  '5G Active Testing':
    'Establish 5G Active Testing assurance in {quarter} to validate standalone 5G slicing, VoNR, and enterprise SLA performance.'
};

/**
 * Generates an auto-written strategy line in the required format:
 * "<Operator>: <strategy sentence>"
 */
export function generateSuggestedStrategy(operatorName, productName, quarter = 'Q1') {
  const op = (operatorName || 'Operator').trim();
  const prod = (productName || 'Mobileum Solution').trim();
  const q = quarter || 'Q1';
  const template = PRODUCT_STRATEGY_TEMPLATES[prod];
  if (template) {
    return `${op}: ${template.replace(/\{quarter\}/g, q)}`;
  }
  return `${op}: Plan commercial rollout and technical validation for ${prod} in ${q} 2027 to capture incremental revenue and operational resilience.`;
}
