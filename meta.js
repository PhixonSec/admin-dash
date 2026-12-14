export const STATUS = { new: 'New', in_progress: 'In progress', closed: 'Closed' };
export const DEPT = { red_team: 'Red Team', grc: 'ISO 27001 / GRC', hardware: 'Hardware', antivirus: 'Antivirus', general: 'General' };
export const CATEGORY = { lead: 'Lead', support: 'Support', partnership: 'Partnership', spam: 'Spam', other: 'Other' };
export const PRIORITY = { low: 'Low', normal: 'Normal', high: 'High' };
export const SERVICES = ['Red Team Operations', 'ISO 27001 Readiness', 'Hardware & Embedded Analysis', 'Antivirus Engine', 'Not sure yet'];
export const SIZES = ['1-10', '11-50', '51-200', '201-1000', '1000+'];
// Default department when none has been assigned yet.
export const SERVICE_DEPT = {
  'Red Team Operations': 'red_team',
  'ISO 27001 Readiness': 'grc',
  'Hardware & Embedded Analysis': 'hardware',
  'Antivirus Engine': 'antivirus',
  'Not sure yet': 'general',
};