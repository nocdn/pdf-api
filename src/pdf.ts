import { Hono } from "hono";
import { join } from "path";
import { randomUUID } from "crypto";
import { mkdir, rm, readdir } from "fs/promises";
import { operations } from "./operations";

const pdf = new Hono();

const maxFileSizeMB =
  Number.parseInt(process.env.MAX_FILE_SIZE_MB ?? "", 10) || 200;
const maxFileSize = maxFileSizeMB * 1024 * 1024;

pdf.get("/", (c) => {
  return c.json({
    operations,
    globalParameters: {
      upw: {
        type: "string",
        required: false,
        description:
          "User password for reading an encrypted input PDF (not needed for encrypt/decrypt operations which have their own password fields).",
      },
      opw: {
        type: "string",
        required: false,
        description:
          "Owner password for reading an encrypted input PDF (not needed for encrypt/decrypt operations which have their own password fields).",
      },
    },
    limits: {
      maxFileSizeMB,
    },
  });
});

pdf.post("/", async (c) => {
  const tmpDir = join("/tmp", `pdf-api-${randomUUID()}`);

  try {
    await mkdir(tmpDir, { recursive: true });

    const body = await c.req.parseBody({ all: true });

    const operation = body.operation;
    if (typeof operation !== "string" || !(operation in operations)) {
      return c.json(
        {
          error: "Invalid or missing 'operation' field",
          availableOperations: Object.keys(operations),
        },
        400,
      );
    }

    const opDef = operations[operation];

    // Collect uploaded files
    const rawFiles = body.file;
    const files: File[] = [];
    if (Array.isArray(rawFiles)) {
      for (const f of rawFiles) {
        if (f instanceof File) files.push(f);
      }
    } else if (rawFiles instanceof File) {
      files.push(rawFiles);
    }

    if (files.length === 0) {
      return c.json(
        { error: "No PDF file uploaded. Use the 'file' field." },
        400,
      );
    }

    if (!opDef.acceptsMultipleFiles && files.length > 1) {
      return c.json(
        {
          error: `Operation '${operation}' accepts only a single file.`,
        },
        400,
      );
    }

    if (opDef.acceptsMultipleFiles && files.length < 2) {
      return c.json(
        {
          error: `Operation '${operation}' requires at least 2 files.`,
        },
        400,
      );
    }

    // Validate file sizes
    for (const file of files) {
      if (file.size > maxFileSize) {
        return c.json(
          {
            error: `File '${file.name}' exceeds the maximum size of ${maxFileSizeMB}MB.`,
          },
          413,
        );
      }
    }

    // Save files to temp directory
    const inputPaths: string[] = [];
    for (let i = 0; i < files.length; i++) {
      const safeName = `input_${i}.pdf`;
      const filePath = join(tmpDir, safeName);
      await Bun.write(filePath, files[i]);
      inputPaths.push(filePath);
    }

    // Extract params from form body
    const params: Record<string, string> = {};
    for (const [key, value] of Object.entries(body)) {
      if (key !== "file" && key !== "operation" && typeof value === "string") {
        params[key] = value;
      }
    }

    // Validate required operation parameters
    for (const [paramName, paramDef] of Object.entries(opDef.parameters)) {
      if (paramDef.required && !params[paramName]) {
        // For encrypt/decrypt, opw/upw are both operation params and could come from global
        return c.json(
          {
            error: `Missing required parameter '${paramName}' for operation '${operation}'.`,
            parameter: paramDef,
          },
          400,
        );
      }
    }

    // Build and execute pdfcpu command
    const result = await runOperation(operation, params, inputPaths, tmpDir);

    if (result.error) {
      return c.json({ error: result.error }, 422);
    }

    if (result.json) {
      return c.json(result.json);
    }

    if (result.filePath) {
      const data = await Bun.file(result.filePath).arrayBuffer();
      return new Response(data, {
        headers: {
          "Content-Type": result.contentType ?? "application/pdf",
          "Content-Disposition": `attachment; filename="${result.fileName ?? "result.pdf"}"`,
        },
      });
    }

    return c.json({ error: "Unexpected processing error" }, 500);
  } finally {
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});

interface OperationResult {
  error?: string;
  json?: object;
  filePath?: string;
  fileName?: string;
  contentType?: string;
}

async function exec(
  args: string[],
  cwd?: string,
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const proc = Bun.spawn(args, {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
  });
  const exitCode = await proc.exited;
  const stdout = await new Response(proc.stdout).text();
  const stderr = await new Response(proc.stderr).text();
  return { exitCode, stdout, stderr };
}

function addPasswordFlags(args: string[], params: Record<string, string>) {
  if (params.upw) {
    args.push("-upw", params.upw);
  }
  if (params.opw) {
    args.push("-opw", params.opw);
  }
}

async function runOperation(
  operation: string,
  params: Record<string, string>,
  inputPaths: string[],
  tmpDir: string,
): Promise<OperationResult> {
  const inputPath = inputPaths[0];
  const outputPath = join(tmpDir, "output.pdf");

  switch (operation) {
    case "info":
      return runInfo(params, inputPath);
    case "split":
      return runSplit(params, inputPath, tmpDir);
    case "merge":
      return runMerge(params, inputPaths, tmpDir);
    case "rotate":
      return runRotate(params, inputPath, outputPath);
    case "trim":
      return runTrim(params, inputPath, outputPath);
    case "optimize":
      return runOptimize(params, inputPath, outputPath);
    case "validate":
      return runValidate(params, inputPath);
    case "resize":
      return runResize(params, inputPath, outputPath);
    case "crop":
      return runCrop(params, inputPath, outputPath);
    case "encrypt":
      return runEncrypt(params, inputPath, outputPath);
    case "decrypt":
      return runDecrypt(params, inputPath, outputPath);
    case "collect":
      return runCollect(params, inputPath, outputPath);
    default:
      return { error: `Unknown operation: ${operation}` };
  }
}

async function runInfo(
  params: Record<string, string>,
  inputPath: string,
): Promise<OperationResult> {
  const args = ["pdfcpu", "info", "-json"];
  if (params.pages) {
    args.push("-pages", params.pages);
  }
  addPasswordFlags(args, params);
  args.push(inputPath);

  const { exitCode, stdout, stderr } = await exec(args);
  if (exitCode !== 0) {
    return { error: `pdfcpu info failed: ${stderr.trim()}` };
  }

  try {
    const parsed = JSON.parse(stdout);
    const info = parsed.infos?.[0] ?? parsed.Infos?.[0] ?? parsed;
    delete info.source;
    return { json: info };
  } catch {
    return { error: `Failed to parse pdfcpu info output: ${stdout.trim()}` };
  }
}

async function runSplit(
  params: Record<string, string>,
  inputPath: string,
  tmpDir: string,
): Promise<OperationResult> {
  const outDir = join(tmpDir, "split_output");
  await mkdir(outDir, { recursive: true });

  const mode = params.mode || "span";
  const args = ["pdfcpu", "split", "-m", mode];
  addPasswordFlags(args, params);
  args.push(inputPath, outDir);

  if (mode === "span" && params.span) {
    args.push(params.span);
  } else if (mode === "page" && params.pages) {
    args.push(...params.pages.split(",").map((p) => p.trim()));
  }

  const { exitCode, stderr } = await exec(args);
  if (exitCode !== 0) {
    return { error: `pdfcpu split failed: ${stderr.trim()}` };
  }

  // Zip the output files
  const outputFiles = (await readdir(outDir)).filter((f) =>
    f.toLowerCase().endsWith(".pdf"),
  );
  if (outputFiles.length === 0) {
    return { error: "Split produced no output files." };
  }

  const zipPath = join(tmpDir, "split_result.zip");
  const zipArgs = ["zip", "-j", zipPath, ...outputFiles.map((f) => join(outDir, f))];
  const zipResult = await exec(zipArgs);
  if (zipResult.exitCode !== 0) {
    return { error: `Failed to create zip: ${zipResult.stderr.trim()}` };
  }

  return {
    filePath: zipPath,
    fileName: "split_result.zip",
    contentType: "application/zip",
  };
}

async function runMerge(
  params: Record<string, string>,
  inputPaths: string[],
  tmpDir: string,
): Promise<OperationResult> {
  const outputPath = join(tmpDir, "merged.pdf");
  const args = ["pdfcpu", "merge"];
  addPasswordFlags(args, params);
  args.push(outputPath, ...inputPaths);

  const { exitCode, stderr } = await exec(args);
  if (exitCode !== 0) {
    return { error: `pdfcpu merge failed: ${stderr.trim()}` };
  }

  return {
    filePath: outputPath,
    fileName: "merged.pdf",
    contentType: "application/pdf",
  };
}

async function runRotate(
  params: Record<string, string>,
  inputPath: string,
  outputPath: string,
): Promise<OperationResult> {
  const args = ["pdfcpu", "rotate"];
  if (params.pages) {
    args.push("-p", params.pages);
  }
  addPasswordFlags(args, params);
  args.push(inputPath, params.rotation, outputPath);

  const { exitCode, stderr } = await exec(args);
  if (exitCode !== 0) {
    return { error: `pdfcpu rotate failed: ${stderr.trim()}` };
  }

  return {
    filePath: outputPath,
    fileName: "rotated.pdf",
    contentType: "application/pdf",
  };
}

async function runTrim(
  params: Record<string, string>,
  inputPath: string,
  outputPath: string,
): Promise<OperationResult> {
  const args = ["pdfcpu", "trim", "-p", params.pages];
  addPasswordFlags(args, params);
  args.push(inputPath, outputPath);

  const { exitCode, stderr } = await exec(args);
  if (exitCode !== 0) {
    return { error: `pdfcpu trim failed: ${stderr.trim()}` };
  }

  return {
    filePath: outputPath,
    fileName: "trimmed.pdf",
    contentType: "application/pdf",
  };
}

async function runOptimize(
  params: Record<string, string>,
  inputPath: string,
  outputPath: string,
): Promise<OperationResult> {
  const args = ["pdfcpu", "optimize"];
  addPasswordFlags(args, params);
  args.push(inputPath, outputPath);

  const { exitCode, stderr } = await exec(args);
  if (exitCode !== 0) {
    return { error: `pdfcpu optimize failed: ${stderr.trim()}` };
  }

  return {
    filePath: outputPath,
    fileName: "optimized.pdf",
    contentType: "application/pdf",
  };
}

async function runValidate(
  params: Record<string, string>,
  inputPath: string,
): Promise<OperationResult> {
  const mode = params.mode || "relaxed";
  const args = ["pdfcpu", "validate", "-m", mode];
  addPasswordFlags(args, params);
  args.push(inputPath);

  const { exitCode, stdout, stderr } = await exec(args);
  const output = (stdout + "\n" + stderr).trim();

  return {
    json: {
      valid: exitCode === 0,
      mode,
      message: output || (exitCode === 0 ? "Validation successful" : "Validation failed"),
    },
  };
}

async function runResize(
  params: Record<string, string>,
  inputPath: string,
  outputPath: string,
): Promise<OperationResult> {
  const args = ["pdfcpu", "resize"];
  if (params.pages) {
    args.push("-p", params.pages);
  }
  addPasswordFlags(args, params);
  args.push("--", params.description, inputPath, outputPath);

  const { exitCode, stderr } = await exec(args);
  if (exitCode !== 0) {
    return { error: `pdfcpu resize failed: ${stderr.trim()}` };
  }

  return {
    filePath: outputPath,
    fileName: "resized.pdf",
    contentType: "application/pdf",
  };
}

async function runCrop(
  params: Record<string, string>,
  inputPath: string,
  outputPath: string,
): Promise<OperationResult> {
  const args = ["pdfcpu", "crop"];
  if (params.pages) {
    args.push("-p", params.pages);
  }
  addPasswordFlags(args, params);
  args.push("--", params.description, inputPath, outputPath);

  const { exitCode, stderr } = await exec(args);
  if (exitCode !== 0) {
    return { error: `pdfcpu crop failed: ${stderr.trim()}` };
  }

  return {
    filePath: outputPath,
    fileName: "cropped.pdf",
    contentType: "application/pdf",
  };
}

async function runEncrypt(
  params: Record<string, string>,
  inputPath: string,
  outputPath: string,
): Promise<OperationResult> {
  const args = ["pdfcpu", "encrypt"];
  if (params.mode) {
    args.push("-mode", params.mode);
  }
  if (params.key) {
    args.push("-key", params.key);
  }
  if (params.perm) {
    args.push("-perm", params.perm);
  }
  if (params.upw) {
    args.push("-upw", params.upw);
  }
  args.push("-opw", params.opw);
  args.push(inputPath, outputPath);

  const { exitCode, stderr } = await exec(args);
  if (exitCode !== 0) {
    return { error: `pdfcpu encrypt failed: ${stderr.trim()}` };
  }

  return {
    filePath: outputPath,
    fileName: "encrypted.pdf",
    contentType: "application/pdf",
  };
}

async function runDecrypt(
  params: Record<string, string>,
  inputPath: string,
  outputPath: string,
): Promise<OperationResult> {
  const args = ["pdfcpu", "decrypt"];
  if (params.upw) {
    args.push("-upw", params.upw);
  }
  if (params.opw) {
    args.push("-opw", params.opw);
  }
  args.push(inputPath, outputPath);

  const { exitCode, stderr } = await exec(args);
  if (exitCode !== 0) {
    return { error: `pdfcpu decrypt failed: ${stderr.trim()}` };
  }

  return {
    filePath: outputPath,
    fileName: "decrypted.pdf",
    contentType: "application/pdf",
  };
}

async function runCollect(
  params: Record<string, string>,
  inputPath: string,
  outputPath: string,
): Promise<OperationResult> {
  const args = ["pdfcpu", "collect", "-p", params.pages];
  addPasswordFlags(args, params);
  args.push(inputPath, outputPath);

  const { exitCode, stderr } = await exec(args);
  if (exitCode !== 0) {
    return { error: `pdfcpu collect failed: ${stderr.trim()}` };
  }

  return {
    filePath: outputPath,
    fileName: "collected.pdf",
    contentType: "application/pdf",
  };
}

export default pdf;
