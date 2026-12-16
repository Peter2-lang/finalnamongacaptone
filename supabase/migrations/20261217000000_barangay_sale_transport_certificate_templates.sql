-- Adds barangay certification formats for Canipaan, Manalog, Manlico and Pondol, transcribed from
-- certifications issued by those barangays (sale and transport of live pigs).
-- Generated from BARANGAY_SALE_TRANSPORT_TEMPLATES in src/data/certificateTemplates.ts.
-- Each template is linked to its barangay (barangay_id), which also satisfies databases where
-- certificate_templates.barangay_id is still NOT NULL. Templates whose barangay is missing are skipped.
-- Idempotent: an existing template with the same code (including admin edits) is left untouched.

INSERT INTO public.certificate_templates (code, name, template_body, template_data, css_styles, is_active, is_archived, barangay_id)
SELECT t.code, t.name, t.body, t.data, '{}'::jsonb, TRUE, FALSE, b.id
FROM (VALUES
  (
    $tpl$tpl-canipaan-sale$tpl$,
    $tpl$Barangay Canipaan Certification of Live Pig Sale$tpl$,
    $tpl$TO WHOM IT MAY CONCERN:

THIS IS TO CERTIFY that {{resident_name}}, {{resident_profile}}, is a bonafide resident of {{purok}}, Barangay {{barangay}}, Hinunangan, Southern Leyte.

THIS CERTIFIES FURTHER that the above-named person is the owner of {{number_of_pigs_words}} ({{number_of_pigs}}) LIVE PIG ({{swine_class}}), which were sold to {{buyer_name}} at a price of {{price_per_kilo}} per kilo and are currently being transported to {{destination}}.

THIS CERTIFICATION is being issued upon request of the herein interested person for whatever legal purpose this may serve.

DONE and ISSUED this {{date_issued_long}} at Barangay {{barangay}}, Hinunangan, Southern Leyte.

Comm. Tax Cert. No.: {{ctc_number}}$tpl$,
    $tpl${
  "barangay": "Canipaan",
  "documentType": "Animal Sale Certification",
  "documentTitle": "BARANGAY CERTIFICATION",
  "description": "Ownership, sale and transport of live pigs as issued by Barangay Canipaan.",
  "titleFont": "serif_bold",
  "language": "english",
  "pageSize": "A4",
  "orientation": "portrait",
  "header": {
    "countryText": "Republic of the Philippines",
    "provinceText": "Province of Southern Leyte",
    "municipalityText": "Municipality of Hinunangan",
    "barangayText": "BARANGAY CANIPAAN",
    "officeTitle": "OFFICE OF THE PUNONG BARANGAY",
    "borderStyle": "single"
  },
  "logos": [
    {
      "id": "logo-can-1",
      "type": "barangay",
      "position": "left",
      "barangayName": "CANIPAAN",
      "widthPx": 75,
      "heightPx": 75,
      "order": 1,
      "visible": true
    }
  ],
  "watermark": {
    "enabled": true,
    "type": "barangay",
    "opacity": 0.1,
    "position": "center",
    "size": "large"
  },
  "templateFields": [
    {
      "key": "resident_profile",
      "label": "Nationality, sex, age and civil status (e.g. Filipino, male, of legal age, single)",
      "required": true,
      "defaultValue": "Filipino, of legal age"
    },
    {
      "key": "purok",
      "label": "Purok (e.g. Purok E)",
      "required": true
    },
    {
      "key": "swine_class",
      "label": "Class of pigs (e.g. FATTENING)",
      "required": true,
      "defaultValue": "FATTENING"
    },
    {
      "key": "ctc_number",
      "label": "Community Tax Certificate No.",
      "required": false
    }
  ],
  "signatories": [
    {
      "id": "sig-can-1",
      "name": "HON. FELMAR G. SISICAN",
      "position": "Punong Barangay",
      "showSignatureImage": false,
      "showSignatureLine": true,
      "order": 1,
      "alignment": "right",
      "section": "right"
    },
    {
      "id": "sig-can-2",
      "name": "HON. DEXTER C. BUTA, SR.",
      "position": "Committee on Agriculture",
      "showSignatureImage": false,
      "showSignatureLine": true,
      "order": 2,
      "alignment": "left",
      "section": "left"
    },
    {
      "id": "sig-can-3",
      "name": "{{resident_name}}",
      "position": "Owner",
      "showSignatureImage": false,
      "showSignatureLine": true,
      "order": 3,
      "alignment": "right"
    }
  ],
  "receipt": {
    "showReceiptBox": true,
    "formatStyle": "standard",
    "orNumber": "",
    "amountPaid": ""
  },
  "isActive": true,
  "isDefaultPreset": true,
  "createdAt": "2026-12-17T00:00:00.000Z",
  "updatedAt": "2026-12-17T00:00:00.000Z"
}$tpl$::jsonb
  ),
  (
    $tpl$tpl-manalog-sale$tpl$,
    $tpl$Barangay Manalog Certification of Hog Sale and Transport$tpl$,
    $tpl$TO WHOM IT MAY CONCERN:

This is to CERTIFY that {{resident_name}}, {{resident_profile}}, is a resident of {{purok}}, Barangay {{barangay}}, Hinunangan, Southern Leyte.

This FURTHER CERTIFIES that the aforementioned is engaged in hog raising/fattening of hogs as an alternative source of income located in the same address.

This CERTIFIES FINALLY that {{buyer_name}}, a resident of {{buyer_address}}, bought {{number_of_pigs}} head(s) fattening from the above-mentioned person, and is planning to transport them to {{destination}}.

This certification is issued upon the request of the herein interested party for transport purposes or any legal purposes this may serve best.

Given and issued this {{date_issued_long}} at Barangay {{barangay}}, Hinunangan, Southern Leyte.$tpl$,
    $tpl${
  "barangay": "Manalog",
  "documentType": "Animal Sale Certification",
  "documentTitle": "BARANGAY CERTIFICATION",
  "description": "Hog raising, sale and transport certification as issued by Barangay Manalog.",
  "titleFont": "serif_underline",
  "language": "english",
  "pageSize": "A4",
  "orientation": "portrait",
  "header": {
    "countryText": "Republic of the Philippines",
    "provinceText": "Province of Southern Leyte",
    "municipalityText": "Municipality of Hinunangan",
    "barangayText": "BARANGAY MANALOG",
    "officeTitle": "OFFICE OF THE PUNONG BARANGAY",
    "borderStyle": "single"
  },
  "logos": [
    {
      "id": "logo-man-1",
      "type": "barangay",
      "position": "left",
      "barangayName": "MANALOG",
      "widthPx": 75,
      "heightPx": 75,
      "order": 1,
      "visible": true
    },
    {
      "id": "logo-man-2",
      "type": "bagong_pilipinas",
      "position": "right",
      "widthPx": 70,
      "heightPx": 70,
      "order": 2,
      "visible": true
    }
  ],
  "watermark": {
    "enabled": true,
    "type": "barangay",
    "opacity": 0.1,
    "position": "center",
    "size": "large"
  },
  "templateFields": [
    {
      "key": "resident_profile",
      "label": "Age, civil status and citizenship (e.g. of legal age, married, Filipino citizen)",
      "required": true,
      "defaultValue": "of legal age, Filipino citizen"
    },
    {
      "key": "purok",
      "label": "Purok (e.g. Purok 2)",
      "required": true
    }
  ],
  "noteText": "Not Valid Without Official Seal",
  "signatories": [
    {
      "id": "sig-man-1",
      "name": "HON. MARK NIÑO T. MARIANO",
      "position": "Punong Barangay",
      "showSignatureImage": false,
      "showSignatureLine": true,
      "order": 1,
      "alignment": "right",
      "section": "right"
    },
    {
      "id": "sig-man-2",
      "name": "DANILO P. DATOY",
      "position": "Comm. On Agriculture",
      "showSignatureImage": false,
      "showSignatureLine": true,
      "order": 2,
      "alignment": "left",
      "section": "left"
    }
  ],
  "receipt": {
    "showReceiptBox": true,
    "formatStyle": "standard",
    "orNumber": "",
    "amountPaid": ""
  },
  "isActive": true,
  "isDefaultPreset": true,
  "createdAt": "2026-12-17T00:00:00.000Z",
  "updatedAt": "2026-12-17T00:00:00.000Z"
}$tpl$::jsonb
  ),
  (
    $tpl$tpl-manlico-transport$tpl$,
    $tpl$Barangay Manlico Certification for Transport of Purchased Swine$tpl$,
    $tpl$TO WHOM IT MAY CONCERN:

THIS IS TO CERTIFY that {{buyer_name}}, legal age with resident address at {{buyer_address}}.

This is to certify further that the subject person would like to travel with his/her {{number_of_pigs}} heads purchased swine owned by {{resident_name}} from Bgy. {{barangay}}, Hinunangan, So. Leyte to {{destination}} and the undersigned has no comment on it.

This is to Certify Further that the swine purchased has no symptoms of African Swine Fever (ASF).

This Certification is being issued upon the request of the above-named person to support to transport the said purchased Swine.

Done this {{date_issued_long}} at the Barangay {{barangay}}, Hinunangan, Southern Leyte, Philippines.$tpl$,
    $tpl${
  "barangay": "Manlico",
  "documentType": "Swine Transport Certification",
  "documentTitle": "CERTIFICATION",
  "description": "Issued to the buyer to transport swine purchased from a Manlico raiser, with the barangay's no-ASF-symptoms statement.",
  "titleFont": "serif_bold",
  "language": "english",
  "pageSize": "A4",
  "orientation": "portrait",
  "header": {
    "countryText": "Republic of the Philippines",
    "provinceText": "Province of Southern Leyte",
    "municipalityText": "Municipality of Hinunangan",
    "barangayText": "BARANGAY MANLICO",
    "officeTitle": "OFFICE OF THE PUNONG BARANGAY",
    "borderStyle": "single"
  },
  "logos": [
    {
      "id": "logo-mlc-1",
      "type": "barangay",
      "position": "left",
      "barangayName": "MANLICO",
      "widthPx": 70,
      "heightPx": 70,
      "order": 1,
      "visible": true
    },
    {
      "id": "logo-mlc-2",
      "type": "municipality",
      "position": "center",
      "widthPx": 70,
      "heightPx": 70,
      "order": 2,
      "visible": true
    },
    {
      "id": "logo-mlc-3",
      "type": "bagong_pilipinas",
      "position": "right",
      "widthPx": 70,
      "heightPx": 70,
      "order": 3,
      "visible": true
    }
  ],
  "watermark": {
    "enabled": false,
    "type": "barangay",
    "opacity": 0.1,
    "position": "center",
    "size": "large"
  },
  "noteText": "BARANGAY MANLICO, HINUNANGAN, SOUTHERN LEYTE • blgumanlico.hinunangan17@gmail.com",
  "signatories": [
    {
      "id": "sig-mlc-1",
      "name": "HON. AMELITO J. BORLAZA",
      "position": "Punong Barangay",
      "showSignatureImage": false,
      "showSignatureLine": true,
      "order": 1,
      "alignment": "right",
      "section": "right"
    },
    {
      "id": "sig-mlc-2",
      "name": "HON. FLORA VILLA B. CAPAPAS",
      "position": "BBO SL-HM-BB-091",
      "showSignatureImage": false,
      "showSignatureLine": true,
      "order": 2,
      "alignment": "right",
      "section": "right",
      "details": "By:"
    }
  ],
  "receipt": {
    "showReceiptBox": true,
    "formatStyle": "standard",
    "orNumber": "",
    "amountPaid": ""
  },
  "isActive": true,
  "isDefaultPreset": true,
  "createdAt": "2026-12-17T00:00:00.000Z",
  "updatedAt": "2026-12-17T00:00:00.000Z"
}$tpl$::jsonb
  ),
  (
    $tpl$tpl-pondol-sale$tpl$,
    $tpl$Barangay Pondol Certification of Live Pig Sale (ASF-free)$tpl$,
    $tpl$TO WHOM IT MAY CONCERN:

THIS IS TO CERTIFY that {{resident_name}}, of legal age, is a resident of {{purok}}, Barangay {{barangay}}, Hinunangan, Southern Leyte.

THIS CERTIFIES FURTHER that the above-named person is the owner of {{number_of_pigs_words}} ({{number_of_pigs}}) live pig ({{swine_class}}) which are sold to {{buyer_name}} of {{buyer_address}} and that Barangay {{barangay}} is free of African Swine Fever and therefore the {{number_of_pigs_words}} ({{number_of_pigs}}) heads of live pigs ({{swine_class}}) are free from African Swine Fever.

OWNER: {{resident_name}} | NO. OF HEADS: {{number_of_pigs}} | PRICE PER KILO: {{price_per_kilo}} | TOTAL KGS.: {{total_kgs}} | TOTAL PRICE: {{total_price}}

THIS CERTIFICATION is issued upon request of the herein interested party for traveling to {{destination}} and for whatever legal intent and purpose this may serve.

ISSUED this {{date_issued_long}} at {{barangay}}, Hinunangan, Southern Leyte, Philippines.$tpl$,
    $tpl${
  "barangay": "Pondol",
  "documentType": "Animal Sale Certification",
  "documentTitle": "CERTIFICATION",
  "description": "Sale of live pigs with price, total weight and the barangay ASF-free statement, as issued by Barangay Pondol.",
  "titleFont": "gothic",
  "language": "english",
  "pageSize": "A4",
  "orientation": "portrait",
  "header": {
    "countryText": "Republic of the Philippines",
    "provinceText": "Province of Southern Leyte",
    "municipalityText": "Municipality of Hinunangan",
    "barangayText": "BARANGAY PONDOL",
    "officeTitle": "OFFICE OF THE PUNONG BARANGAY",
    "borderStyle": "single"
  },
  "logos": [
    {
      "id": "logo-pon-1",
      "type": "barangay",
      "position": "left",
      "barangayName": "PONDOL",
      "widthPx": 70,
      "heightPx": 70,
      "order": 1,
      "visible": true
    },
    {
      "id": "logo-pon-2",
      "type": "bagong_pilipinas",
      "position": "right",
      "widthPx": 70,
      "heightPx": 70,
      "order": 2,
      "visible": true
    }
  ],
  "watermark": {
    "enabled": false,
    "type": "barangay",
    "opacity": 0.1,
    "position": "center",
    "size": "large"
  },
  "templateFields": [
    {
      "key": "purok",
      "label": "Purok (e.g. Purok Nangka)",
      "required": true
    },
    {
      "key": "swine_class",
      "label": "Class of pigs (e.g. fattening)",
      "required": true,
      "defaultValue": "fattening"
    },
    {
      "key": "total_kgs",
      "label": "Total weight sold (kg)",
      "required": true
    }
  ],
  "signatories": [
    {
      "id": "sig-pon-1",
      "name": "{{resident_name}}",
      "position": "Owner",
      "showSignatureImage": false,
      "showSignatureLine": true,
      "order": 1,
      "alignment": "left"
    },
    {
      "id": "sig-pon-2",
      "name": "{{buyer_name}}",
      "position": "Buyer",
      "showSignatureImage": false,
      "showSignatureLine": true,
      "order": 2,
      "alignment": "right"
    },
    {
      "id": "sig-pon-3",
      "name": "HON. ANNABELLE L. BAYANO",
      "position": "Kagawad/Comm. On Agriculture",
      "showSignatureImage": false,
      "showSignatureLine": true,
      "order": 3,
      "alignment": "left",
      "section": "left"
    },
    {
      "id": "sig-pon-4",
      "name": "HON. GREGY L. FIEL",
      "position": "Punong Barangay",
      "showSignatureImage": false,
      "showSignatureLine": true,
      "order": 4,
      "alignment": "right",
      "section": "certified_by"
    }
  ],
  "receipt": {
    "showReceiptBox": true,
    "formatStyle": "standard",
    "orNumber": "",
    "amountPaid": ""
  },
  "isActive": true,
  "isDefaultPreset": true,
  "createdAt": "2026-12-17T00:00:00.000Z",
  "updatedAt": "2026-12-17T00:00:00.000Z"
}$tpl$::jsonb
  )
) AS t(code, name, body, data)
JOIN public.barangays b ON lower(b.name) = lower(t.data->>'barangay')
ON CONFLICT (code) DO NOTHING;
