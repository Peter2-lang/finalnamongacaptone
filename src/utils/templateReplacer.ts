export interface TemplateDataContext {
  resident_name?: string;
  farmer_name?: string;
  farmer_address?: string;
  barangay?: string;
  municipality?: string;
  province?: string;
  number_of_pigs?: string | number;
  heads?: string | number;
  buyer_name?: string;
  buyer_address?: string;
  swine_identification?: string;
  certificate_number?: string;
  punong_barangay?: string;
  transport_origin?: string;
  destination?: string;
  purpose?: string;
  date_issued?: string;
  issue_date?: string;
  or_number?: string;
  price_per_kilo?: string | number;
  amount_paid?: string | number;
  animal_type?: string;
  farmer_age_civil_status?: string;
  association_name?: string;
  swine_age?: string;
  female_count?: string | number;
  male_count?: string | number;
  color_description?: string;
  issued_at?: string;
  [key: string]: any;
}

export const AVAILABLE_PLACEHOLDERS = [
  { key: '{{resident_name}}', label: 'Resident / Farmer Name', sample: 'Selected farmer from registry' },
  { key: '{{farmer_address}}', label: 'Farmer Address', sample: 'Registered farmer address' },
  { key: '{{barangay}}', label: 'Barangay Name', sample: 'Nava' },
  { key: '{{municipality}}', label: 'Municipality', sample: 'Hinunangan' },
  { key: '{{province}}', label: 'Province', sample: 'Southern Leyte' },
  { key: '{{number_of_pigs}}', label: 'Number of Heads / Pigs', sample: 'Count of selected registered swine' },
  { key: '{{buyer_name}}', label: 'Buyer Name', sample: 'Entered for this transaction' },
  { key: '{{buyer_address}}', label: 'Buyer Address', sample: 'Buyer address' },
  { key: '{{destination}}', label: 'Destination / Buyer Address', sample: 'Entered for this transaction' },
  { key: '{{purpose}}', label: 'Purpose', sample: 'whatever legal purpose it may serve best' },
  { key: '{{date_issued}}', label: 'Date of Issuance', sample: 'September 22, 2026' },
  { key: '{{certificate_number}}', label: 'Certificate Number', sample: 'Certificate number' },
  { key: '{{swine_identification}}', label: 'Swine Identification', sample: 'Selected swine identification' },
  { key: '{{punong_barangay}}', label: 'Punong Barangay', sample: 'Authorized signatory name' },
  { key: '{{transport_origin}}', label: 'Transport Origin', sample: 'Registered barangay' },
  { key: '{{or_number}}', label: 'Official Receipt (O.R.) Number', sample: 'Entered when applicable' },
  { key: '{{price_per_kilo}}', label: 'Price per Kilo / Amount', sample: 'Entered for this transaction' },
  { key: '{{amount_paid}}', label: 'Amount Paid (PHP)', sample: 'Entered when applicable' },
  { key: '{{animal_type}}', label: 'Animal Description', sample: 'market hogs' },
  { key: '{{association_name}}', label: 'Association / Cooperative', sample: 'Configured registry detail' },
  { key: '{{farmer_age_civil_status}}', label: 'Age / Civil Status (Bisaya)', sample: 'Configured registry detail' },
  { key: '{{swine_age}}', label: 'Swine Age (e.g. 3 ka Buwan)', sample: 'Calculated from selected registry records' },
  { key: '{{female_count}}', label: 'Female Head Count', sample: 'Calculated from selected registry records' },
  { key: '{{male_count}}', label: 'Male Head Count', sample: 'Calculated from selected registry records' },
  { key: '{{color_description}}', label: 'Color / Breed Description', sample: 'Assorted (White / Cross)' },
  { key: '{{issued_at}}', label: 'Place of Issuance', sample: 'Barangay Nava, Hinunangan, Southern Leyte' },
  { key: '{{number_of_pigs_words}}', label: 'Number of Heads in Words', sample: 'ELEVEN' },
  { key: '{{date_issued_long}}', label: 'Date Issued (10th day of December, 2026)', sample: '10th day of December, 2026' },
  { key: '{{total_price}}', label: 'Total Price (price per kilo x total kgs)', sample: '₱47,640.00' },
];

const ONES = ['ZERO','ONE','TWO','THREE','FOUR','FIVE','SIX','SEVEN','EIGHT','NINE','TEN','ELEVEN','TWELVE','THIRTEEN','FOURTEEN','FIFTEEN','SIXTEEN','SEVENTEEN','EIGHTEEN','NINETEEN'];
const TENS = ['','','TWENTY','THIRTY','FORTY','FIFTY','SIXTY','SEVENTY','EIGHTY','NINETY'];

/** 11 -> "ELEVEN", 125 -> "ONE HUNDRED TWENTY-FIVE"; as written on barangay certifications. */
export function numberToWords(value: unknown): string {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 9999) return '';
  const below100 = (x: number) => x < 20 ? ONES[x] : `${TENS[Math.floor(x / 10)]}${x % 10 ? `-${ONES[x % 10]}` : ''}`;
  const below1000 = (x: number) => x < 100 ? below100(x) : `${ONES[Math.floor(x / 100)]} HUNDRED${x % 100 ? ` ${below100(x % 100)}` : ''}`;
  return n < 1000 ? below1000(n) : `${ONES[Math.floor(n / 1000)]} THOUSAND${n % 1000 ? ` ${below1000(n % 1000)}` : ''}`;
}

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const ordinal = (day: number) => `${day}${day % 100 >= 11 && day % 100 <= 13 ? 'th' : ['th','st','nd','rd'][day % 10] || 'th'}`;

/** "2026-12-10" or "December 10, 2026" -> "10th day of December, 2026". */
export function formatIssuedDayLong(value: unknown): string {
  const text = String(value ?? '').trim();
  if (!text) return '';
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const date = iso ? new Date(Date.UTC(+iso[1], +iso[2] - 1, +iso[3])) : new Date(`${text} UTC`);
  if (!Number.isFinite(date.getTime())) return text;
  return `${ordinal(date.getUTCDate())} day of ${MONTHS[date.getUTCMonth()]}, ${date.getUTCFullYear()}`;
}

const firstNumber = (value: unknown) => {
  const match = String(value ?? '').replace(/,/g, '').match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : NaN;
};

/** Price per kilo x total kilograms, e.g. 120 x 397 -> "₱47,640.00". Empty when either is missing. */
export function computeTotalPrice(pricePerKilo: unknown, totalKgs: unknown): string {
  const price = firstNumber(pricePerKilo), kgs = firstNumber(totalKgs);
  if (!Number.isFinite(price) || !Number.isFinite(kgs) || price <= 0 || kgs <= 0) return '';
  return `₱${(price * kgs).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Replaces all {{placeholder}} variables with actual values from data context.
 */
export function replaceTemplatePlaceholders(
  templateText: string | undefined | null,
  data?: TemplateDataContext | null
): string {
  if (typeof templateText !== 'string' || !templateText) return '';
  const safeData = data || {};

  let result = templateText;

  // Normalized map
  const normalized: Record<string, string> = {
    resident_name: safeData.resident_name || safeData.farmer_name || '—',
    farmer_name: safeData.farmer_name || safeData.resident_name || '—',
    farmer_address: safeData.farmer_address || '—',
    barangay: safeData.barangay || '—',
    municipality: safeData.municipality || 'Hinunangan',
    province: safeData.province || 'Southern Leyte',
    number_of_pigs: String(safeData.number_of_pigs ?? safeData.heads ?? '—'),
    heads: String(safeData.heads ?? safeData.number_of_pigs ?? '—'),
    buyer_name: safeData.buyer_name || '—',
    buyer_address: safeData.buyer_address || '—',
    swine_identification: safeData.swine_identification || '—',
    certificate_number: safeData.certificate_number || '—',
    punong_barangay: safeData.punong_barangay || '—',
    transport_origin: safeData.transport_origin || safeData.barangay || '—',
    destination: safeData.destination || '—',
    purpose: safeData.purpose || '—',
    date_issued: safeData.date_issued || safeData.issue_date || '—',
    issue_date: safeData.issue_date || safeData.date_issued || '—',
    or_number: safeData.or_number || '—',
    price_per_kilo: String(safeData.price_per_kilo ?? '—'),
    amount_paid: String(safeData.amount_paid ?? '—'),
    animal_type: safeData.animal_type || '—',
    farmer_age_civil_status: safeData.farmer_age_civil_status || '—',
    association_name: safeData.association_name || '—',
    swine_age: safeData.swine_age || '—',
    female_count: String(safeData.female_count ?? '—'),
    male_count: String(safeData.male_count ?? '—'),
    color_description: safeData.color_description || '—',
    number_of_pigs_words: safeData.number_of_pigs_words || numberToWords(safeData.number_of_pigs ?? safeData.heads) || '—',
    date_issued_long: safeData.date_issued_long || formatIssuedDayLong(safeData.date_issued || safeData.issue_date) || '—',
    total_price: safeData.total_price || computeTotalPrice(safeData.price_per_kilo, safeData.total_kgs) || '—',
    issued_at: safeData.issued_at || (
      safeData.barangay
        ? `Barangay ${safeData.barangay}, Hinunangan, Southern Leyte`
        : '—'
    ),
  };

  // Replace case-insensitively with regex
  Object.keys(normalized).forEach(key => {
    const regex = new RegExp(`{{\\s*${key}\\s*}}`, 'gi');
    result = result.replace(regex, normalized[key]);
  });

  // Handle any custom variables in data
  Object.keys(safeData).forEach(key => {
    if (!normalized[key] && safeData[key] !== undefined && safeData[key] !== null) {
      const regex = new RegExp(`{{\\s*${key}\\s*}}`, 'gi');
      result = result.replace(regex, String(safeData[key]));
    }
  });

  return result;
}
