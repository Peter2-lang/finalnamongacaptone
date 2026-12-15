-- Adds the "Ordinance Compliance Certificate" template (Municipal Ordinance No. 2025-59).
-- Generated from ORDINANCE_COMPLIANCE_CERTIFICATE_TEMPLATE in src/data/certificateTemplates.ts.
-- It is inserted as a DRAFT with blank signatory names: an administrator must fill in the
-- signatories and approve it in Certificate Template Editor before it can be issued.
-- Idempotent: an existing template with the same code (including admin edits) is left untouched.

INSERT INTO public.certificate_templates (code, name, template_body, template_data, css_styles, is_active, is_archived)
VALUES (
  $tpl$tpl-ordinance-compliance-mo-2025-59$tpl$,
  $tpl$Ordinance Compliance Certificate (MO 2025-59 Piggery Regulation)$tpl$,
  $tpl$TO WHOM IT MAY CONCERN:

THIS IS TO CERTIFY that {{resident_name}}, a resident of Barangay {{barangay}}, Hinunangan, Southern Leyte, operates a {{farm_classification}} with {{number_of_pigs}} registered head(s) of swine ({{swine_identification}}).

FURTHER CERTIFY that the said farm was inspected on {{inspection_date}} and found COMPLIANT with Municipal Ordinance No. 2025-59, the Piggery and Poultry Regulation Ordinance of the Municipality of Hinunangan, including its locational, sanitation, waste-management and biosecurity requirements.

This certification is issued upon the request of the above-named person for {{purpose}}, and is valid until {{compliance_valid_until}} unless sooner revoked for violation of the said Ordinance.

Issued this {{date_issued}} at Hinunangan, Southern Leyte, Philippines.$tpl$,
  $tpl${
  "barangay": "All",
  "documentType": "Ordinance Compliance Certificate",
  "documentTitle": "CERTIFICATE OF ORDINANCE COMPLIANCE",
  "description": "Certifies that a swine raiser complies with Hinunangan Municipal Ordinance No. 2025-59 (Piggery and Poultry Regulation Ordinance).",
  "titleFont": "serif_bold",
  "language": "english",
  "pageSize": "A4",
  "orientation": "portrait",
  "reviewStatus": "draft",
  "header": {
    "countryText": "Republic of the Philippines",
    "provinceText": "PROVINCE OF SOUTHERN LEYTE",
    "municipalityText": "Municipality of Hinunangan",
    "barangayText": "OFFICE OF THE MUNICIPAL AGRICULTURIST",
    "officeTitle": "MUNICIPAL LIVESTOCK TASK FORCE",
    "borderStyle": "double"
  },
  "logos": [
    {
      "id": "logo-ord-1",
      "type": "municipality",
      "position": "left",
      "widthPx": 72,
      "heightPx": 72,
      "order": 1,
      "visible": true
    },
    {
      "id": "logo-ord-2",
      "type": "da",
      "position": "center",
      "widthPx": 64,
      "heightPx": 64,
      "order": 2,
      "visible": true
    },
    {
      "id": "logo-ord-3",
      "type": "bagong_pilipinas",
      "position": "right",
      "widthPx": 64,
      "heightPx": 64,
      "order": 3,
      "visible": true
    }
  ],
  "watermark": {
    "enabled": true,
    "type": "municipality",
    "opacity": 0.1,
    "position": "center",
    "size": "large"
  },
  "templateFields": [
    {
      "key": "farm_classification",
      "label": "Farm classification under Section 3 (e.g. Backyard Piggery)",
      "required": true,
      "defaultValue": "Backyard Piggery"
    },
    {
      "key": "inspection_date",
      "label": "Date of inspection",
      "required": true
    },
    {
      "key": "compliance_valid_until",
      "label": "Valid until",
      "required": true
    }
  ],
  "noteText": "Note: Not valid without the official dry seal. Any violation of MO 2025-59 after issuance renders this certificate void.",
  "signatories": [
    {
      "id": "sig-ord-1",
      "name": "",
      "position": "Municipal Agriculturist",
      "showSignatureImage": false,
      "showSignatureLine": true,
      "order": 1,
      "alignment": "center",
      "section": "left",
      "details": "Inspected and verified by:"
    },
    {
      "id": "sig-ord-2",
      "name": "",
      "position": "Municipal Mayor / Chairman, Municipal Livestock Task Force",
      "showSignatureImage": false,
      "showSignatureLine": true,
      "order": 2,
      "alignment": "center",
      "section": "right",
      "details": "Approved by:"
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
  "createdAt": "2026-12-15T00:00:00.000Z",
  "updatedAt": "2026-12-15T00:00:00.000Z"
}$tpl$::jsonb,
  '{}'::jsonb,
  TRUE,
  FALSE
)
ON CONFLICT (code) DO NOTHING;
