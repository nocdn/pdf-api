export interface OperationParam {
  type: "string" | "number";
  required: boolean;
  default?: string | number;
  values?: string[];
  description: string;
}

export interface OperationDef {
  description: string;
  returnsFile: boolean;
  acceptsMultipleFiles: boolean;
  resultContentType: string;
  parameters: Record<string, OperationParam>;
}

export const operations: Record<string, OperationDef> = {
  info: {
    description:
      "Get detailed information about a PDF: page count, PDF version, title, author, encryption status, permissions, and more. Returns JSON.",
    returnsFile: false,
    acceptsMultipleFiles: false,
    resultContentType: "application/json",
    parameters: {
      pages: {
        type: "string",
        required: false,
        description:
          "Page selection to include page boundary details (e.g. '1-5', 'all'). If omitted, only document-level info is returned.",
      },
    },
  },
  split: {
    description:
      "Split a PDF into multiple files. Returns a ZIP archive containing the split PDFs.",
    returnsFile: true,
    acceptsMultipleFiles: false,
    resultContentType: "application/zip",
    parameters: {
      mode: {
        type: "string",
        required: false,
        default: "span",
        values: ["span", "bookmark", "page"],
        description:
          "Split mode: 'span' splits into chunks of N pages, 'bookmark' splits by bookmarks, 'page' splits before specific page numbers",
      },
      span: {
        type: "number",
        required: false,
        default: 1,
        description: "Number of pages per split file (only used with mode=span)",
      },
      pages: {
        type: "string",
        required: false,
        description:
          "Comma-separated page numbers to split before (only used with mode=page), e.g. '2,4,10'",
      },
    },
  },
  merge: {
    description:
      "Merge multiple PDF files into one. Upload 2 or more files. Files are merged in the order they are uploaded.",
    returnsFile: true,
    acceptsMultipleFiles: true,
    resultContentType: "application/pdf",
    parameters: {},
  },
  rotate: {
    description: "Rotate selected pages of a PDF by a multiple of 90 degrees.",
    returnsFile: true,
    acceptsMultipleFiles: false,
    resultContentType: "application/pdf",
    parameters: {
      rotation: {
        type: "number",
        required: true,
        values: [-270, -180, -90, 90, 180, 270] as unknown as string[],
        description: "Rotation angle in degrees",
      },
      pages: {
        type: "string",
        required: false,
        description:
          "Page selection (e.g. '1-3', 'odd', 'even', '1,3,5'). Defaults to all pages.",
      },
    },
  },
  trim: {
    description:
      "Generate a trimmed version of a PDF containing only the selected pages.",
    returnsFile: true,
    acceptsMultipleFiles: false,
    resultContentType: "application/pdf",
    parameters: {
      pages: {
        type: "string",
        required: true,
        description:
          "Page selection (e.g. '1-3', 'odd', 'even', '1,3,5', 'l' for last page).",
      },
    },
  },
  optimize: {
    description:
      "Optimize a PDF by removing redundant page resources and maximizing compression.",
    returnsFile: true,
    acceptsMultipleFiles: false,
    resultContentType: "application/pdf",
    parameters: {},
  },
  validate: {
    description:
      "Validate a PDF against the PDF specification. Returns a JSON result instead of a file.",
    returnsFile: false,
    acceptsMultipleFiles: false,
    resultContentType: "application/json",
    parameters: {
      mode: {
        type: "string",
        required: false,
        default: "relaxed",
        values: ["strict", "relaxed"],
        description:
          "Validation mode. 'strict' validates against the full spec, 'relaxed' ignores common violations.",
      },
    },
  },
  resize: {
    description:
      "Resize selected pages by scale factor, paper size, or specific dimensions.",
    returnsFile: true,
    acceptsMultipleFiles: false,
    resultContentType: "application/pdf",
    parameters: {
      description: {
        type: "string",
        required: true,
        description:
          "pdfcpu resize description string, e.g. 'scale:0.5', 'form:A4', 'dim:400 200'. See pdfcpu docs for full syntax.",
      },
      pages: {
        type: "string",
        required: false,
        description: "Page selection. Defaults to all pages.",
      },
    },
  },
  crop: {
    description: "Crop selected pages of a PDF using a box description.",
    returnsFile: true,
    acceptsMultipleFiles: false,
    resultContentType: "application/pdf",
    parameters: {
      description: {
        type: "string",
        required: true,
        description:
          "pdfcpu crop box description, e.g. '[0 0 200 200]', '100' (margin), 'pos:bl, dim:50% 50%'. See pdfcpu docs for full syntax.",
      },
      pages: {
        type: "string",
        required: false,
        description: "Page selection. Defaults to all pages.",
      },
    },
  },
  encrypt: {
    description:
      "Encrypt a PDF with password protection using AES or RC4 encryption.",
    returnsFile: true,
    acceptsMultipleFiles: false,
    resultContentType: "application/pdf",
    parameters: {
      opw: {
        type: "string",
        required: true,
        description: "Owner password (required). Grants full access to the document.",
      },
      upw: {
        type: "string",
        required: false,
        description:
          "User password. Required to open the document. If not set, the PDF is encrypted but openable by anyone.",
      },
      mode: {
        type: "string",
        required: false,
        default: "aes",
        values: ["rc4", "aes"],
        description: "Encryption algorithm. RC4 is considered insecure.",
      },
      key: {
        type: "string",
        required: false,
        default: "256",
        values: ["40", "128", "256"],
        description:
          "Encryption key length in bits. For RC4: 40 or 128. For AES: 40, 128, or 256.",
      },
      perm: {
        type: "string",
        required: false,
        default: "none",
        values: ["none", "all"],
        description:
          "'none' clears all permission bits (most restrictive). 'all' grants full access.",
      },
    },
  },
  decrypt: {
    description: "Decrypt a PDF and remove password protection.",
    returnsFile: true,
    acceptsMultipleFiles: false,
    resultContentType: "application/pdf",
    parameters: {
      upw: {
        type: "string",
        required: false,
        description: "User password, if the PDF is protected with one.",
      },
      opw: {
        type: "string",
        required: false,
        description: "Owner password, if the PDF is protected with one.",
      },
    },
  },
  collect: {
    description:
      "Create a custom page collection from a PDF. Pages can be reordered, duplicated, or selected.",
    returnsFile: true,
    acceptsMultipleFiles: false,
    resultContentType: "application/pdf",
    parameters: {
      pages: {
        type: "string",
        required: true,
        description:
          "Page selection and ordering, e.g. '1,1,1,2-5', '5,4,3,2,1', '1-3,1-3'. Supports ranges and duplicates.",
      },
    },
  },
};
