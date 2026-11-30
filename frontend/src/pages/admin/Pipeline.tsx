import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, useAuthImage } from "../../lib/api";
import { Badge, Button, Card, Confirm, Empty, ErrorBox, Field, Input, Modal, PageTitle, Select, Spinner, Stat, Table, Td } from "../../components/ui";
import { ImageViewer } from "../../components/ImageViewer";
import { ExamPicker } from "./shared";
import { Check, ChevronDown, ChevronUp, Maximize2, Minimize2, Minus, Plus, RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react";

function detectStudentFromFilename(filename: string, students: any[] = []) {
  if (!students || !students.length) return null;
  const stem = filename.replace(/\.[^/.]+$/, "");
  const clean = stem.toLowerCase();

  // 1. Exact match on register number
  let found = students.find((s) => s.register_number?.toLowerCase() === clean);
  if (found) return found;

  // 2. Token match (split on _, -, space, ., etc.)
  const tokens = stem.split(/[^a-zA-Z0-9]+/).filter(Boolean).map((t) => t.toLowerCase());
  found = students.find((s) => tokens.includes(s.register_number?.toLowerCase()));
  if (found) return found;

  // 3. Substring match
  found = students.find((s) => {
    const reg = s.register_number?.toLowerCase();
    return reg && (clean.includes(reg) || reg.includes(clean));
  });
  return found || null;
}

export function AnswerSheets() {
  const qc = useQueryClient();
  const [examId, setExamId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [single, setSingle] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [drag, setDrag] = useState(false);
  const [report, setReport] = useState<any[] | null>(null);
  const [mapFor, setMapFor] = useState<any | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const sheets = useQuery({
    queryKey: ["sheets", examId],
    queryFn: () => api<any[]>(`/api/answer-sheets${examId ? `?exam_id=${examId}` : ""}`),
    refetchInterval: (q) => (q.state.data?.some((s: any) => s.processing_status === "PROCESSING") ? 2500 : false)
  });
  const students = useQuery({ queryKey: ["students", ""], queryFn: () => api<any[]>("/api/students") });

  const upload = useMutation({
    mutationFn: () => {
      const f = new FormData();
      f.append("exam_id", examId);
      if (studentId) f.append("student_id", studentId);
      f.append("single_sheet", String(single));
      f.append("auto_process", "true");
      files.forEach((x) => f.append("files", x));
      return api("/api/answer-sheets/upload", { form: f });
    },
    onSuccess: (r: any) => {
      setReport(r.results);
      setFiles([]);
      qc.invalidateQueries({ queryKey: ["sheets"] });
    },
  });

  const process = useMutation({
    mutationFn: (id: string) => api(`/api/answer-sheets/${id}/process`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sheets"] })
  });

  const map = useMutation({
    mutationFn: (v: { id: string; student_id: string }) => api(`/api/answer-sheets/${v.id}`, { method: "PATCH", body: { student_id: v.student_id } }),
    onSuccess: () => {
      setMapFor(null);
      qc.invalidateQueries({ queryKey: ["sheets"] });
    }
  });

  const [pick, setPick] = useState("");

  const addFiles = (newFiles: File[]) => {
    // Filter only accepted types: png, jpg, jpeg, pdf, zip
    const valid = newFiles.filter((f) => /\.(png|jpe?g|pdf|zip)$/i.test(f.name));
    setFiles((prev) => {
      const existingNames = new Set(prev.map((p) => p.name));
      const filtered = valid.filter((f) => !existingNames.has(f.name));
      return [...prev, ...filtered];
    });
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDrag(false);
    if (e.dataTransfer.files?.length) {
      addFiles(Array.from(e.dataTransfer.files));
    }
  };

  return (
    <div>
      <PageTitle
        title="Answer sheets"
        sub="Upload scanned sheets (PNG/JPG/PDF or ZIP). Select an entire folder or multiple files; USN in the filename will automatically map to students."
      />
      <Card title="Batch upload">
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="Examination"><ExamPicker value={examId} onChange={setExamId} /></Field>
          <Field label="Student mapping mode">
            <Select value={studentId} onChange={(e) => setStudentId(e.target.value)}>
              <option value="">Auto-map by filename (USN) [Recommended]</option>
              {students.data?.map((s) => (
                <option key={s.id} value={s.id}>
                  Manual override: {s.register_number} — {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <label className="flex items-end gap-2 pb-2 text-sm text-slate-700">
            <input type="checkbox" checked={single} onChange={(e) => setSingle(e.target.checked)} />
            All files are pages of ONE sheet
          </label>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".png,.jpg,.jpeg,.pdf,.zip"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) addFiles(Array.from(e.target.files));
            e.target.value = "";
          }}
        />
        <input
          ref={folderInputRef}
          type="file"
          multiple
          className="hidden"
          {...({ webkitdirectory: "", directory: "" } as any)}
          onChange={(e) => {
            if (e.target.files?.length) addFiles(Array.from(e.target.files));
            e.target.value = "";
          }}
        />

        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={onDrop}
          className={`mt-4 rounded-lg border-2 border-dashed p-6 text-center ${
            drag ? "border-brand-500 bg-brand-50" : "border-slate-300 bg-slate-50/50"
          }`}
        >
          <div className="flex flex-col items-center justify-center gap-2">
            <p className="text-sm font-medium text-slate-700">
              Drag & drop entire folders, ZIP archives, or multiple answer sheets here
            </p>
            <p className="text-xs text-slate-500">
              Supported formats: PNG, JPG, JPEG, PDF, and ZIP archives
            </p>
            <div className="mt-2 flex gap-2">
              <Button variant="secondary" onClick={() => fileInputRef.current?.click()}>
                Choose files or ZIP
              </Button>
              <Button variant="secondary" onClick={() => folderInputRef.current?.click()}>
                Choose folder
              </Button>
            </div>
          </div>
        </div>

        {files.length > 0 && (
          <div className="mt-4">
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-sm font-semibold text-slate-800">
                Selected {files.length} file{files.length > 1 ? "s" : ""} for upload & automatic segmentation:
              </h4>
              <Button variant="ghost" onClick={() => setFiles([])}>Clear selection</Button>
            </div>
            <div className="max-h-60 overflow-y-auto rounded border border-slate-200">
              <Table head={["Filename", "Auto-detected USN", "Matched student", "Status"]}>
                {files.map((f, i) => {
                  const matched = studentId
                    ? students.data?.find((s) => s.id === studentId)
                    : detectStudentFromFilename(f.name, students.data || []);
                  return (
                    <tr key={`${f.name}-${i}`}>
                      <Td><span className="font-mono text-xs">{f.name}</span></Td>
                      <Td>
                        {matched ? (
                          <Badge tone="green">{matched.register_number}</Badge>
                        ) : studentId ? (
                          <Badge tone="blue">Manual override</Badge>
                        ) : (
                          <span className="text-xs text-slate-400">Not detected</span>
                        )}
                      </Td>
                      <Td className="text-xs">
                        {matched ? `${matched.name} (${matched.register_number})` : <span className="text-slate-400">Will prompt or map later</span>}
                      </Td>
                      <Td>
                        {matched || studentId ? (
                          <Badge tone="green">Ready</Badge>
                        ) : (
                          <Badge tone="amber">Unmapped</Badge>
                        )}
                      </Td>
                    </tr>
                  );
                })}
              </Table>
            </div>
          </div>
        )}

        {upload.error && <div className="mt-3"><ErrorBox error={upload.error} /></div>}

        <div className="mt-4 flex items-center gap-3">
          <Button
            disabled={!examId || !files.length || upload.isPending}
            onClick={() => upload.mutate()}
          >
            {upload.isPending ? "Uploading and starting segmentation…" : `Upload & process ${files.length ? `(${files.length} files)` : ""}`}
          </Button>
          {!examId && <span className="text-xs text-amber-600">Please select an examination first</span>}
        </div>

        {report && (
          <div className="mt-4 rounded-md border border-slate-200 bg-white p-3">
            <h5 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Upload and Segmentation Results</h5>
            <ul className="space-y-1 text-sm">
              {report.map((r, i) => (
                <li key={i} className={`flex items-center gap-2 ${r.status === "error" ? "text-red-700" : "text-emerald-700"}`}>
                  <span className="font-mono text-xs">{r.filename}:</span>
                  <span>{r.status === "error" ? r.detail : `${r.status}${r.mapped ? ` → ${r.register_number}` : " (unmapped)"}`}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      <Card className="mt-6" title="Uploaded sheets" actions={<div className="w-64"><ExamPicker value={examId} onChange={setExamId} /></div>}>
        {sheets.isLoading ? <Spinner /> : sheets.error ? <ErrorBox error={sheets.error} /> : !sheets.data?.length ? <Empty title="No answer sheets yet" /> : (
          <Table head={["File", "Student", "Pages", "Status", "Answers", "Flagged", "Message", ""]}>
            {sheets.data.map((s) => (
              <tr key={s.id}>
                <Td><span className="font-mono text-xs">{s.original_filename}</span></Td>
                <Td>{s.register_number ? `${s.register_number} · ${s.student_name}` : <Badge tone="red">unmapped</Badge>}</Td>
                <Td>{s.page_count}</Td>
                <Td><Badge>{s.processing_status}</Badge></Td>
                <Td>{s.answer_count}</Td>
                <Td>{s.flagged_count || ""}</Td>
                <Td className="max-w-xs truncate text-xs text-slate-500">{s.processing_message}</Td>
                <Td>
                  {!s.student_id ? (
                    <Button variant="secondary" onClick={() => setMapFor(s)}>Map student</Button>
                  ) : (
                    s.processing_status !== "PROCESSING" && (
                      <Button variant="ghost" disabled={process.isPending} onClick={() => process.mutate(s.id)}>Re-process</Button>
                    )
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        )}
        {process.error && <div className="mt-3"><ErrorBox error={process.error} /></div>}
      </Card>

      {mapFor && (
        <Modal title={`Map ${mapFor.original_filename}`} onClose={() => setMapFor(null)}>
          <Select value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">Select student…</option>
            {students.data?.map((s) => (
              <option key={s.id} value={s.id}>{s.register_number} — {s.name}</option>
            ))}
          </Select>
          {map.error && <div className="mt-2"><ErrorBox error={map.error} /></div>}
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setMapFor(null)}>Cancel</Button>
            <Button
              disabled={!pick || map.isPending}
              onClick={() => map.mutate({ id: mapFor.id, student_id: pick }, {
                onSuccess: () => {
                  api(`/api/answer-sheets/${mapFor.id}/process`, { method: "POST" })
                    .then(() => qc.invalidateQueries({ queryKey: ["sheets"] }));
                }
              })}
            >
              Map & process
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

export function Segmentation() {
  const qc = useQueryClient();
  const [examId, setExamId] = useState("");
  const [sheetId, setSheetId] = useState("");
  const [variant, setVariant] = useState<"original" | "processed" | "debug">("debug");
  const [pageIdx, setPageIdx] = useState(0);
  const [manual, setManual] = useState<any | null>(null);
  const [confirmRe, setConfirmRe] = useState<any | null>(null);

  const sheets = useQuery({
    queryKey: ["sheets", examId],
    queryFn: () => api<any[]>(`/api/answer-sheets${examId ? `?exam_id=${examId}` : ""}`)
  });

  const seg = useQuery({
    queryKey: ["segments", sheetId],
    queryFn: () => api<any>(`/api/answer-sheets/${sheetId}/segments`),
    enabled: !!sheetId,
    refetchInterval: (q) => (q.state.data?.processing_status === "PROCESSING" ? 2500 : false)
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["segments", sheetId] });
    qc.invalidateQueries({ queryKey: ["sheets"] });
  };

  const approve = useMutation({ mutationFn: (id: string) => api(`/api/answers/${id}/approve`, { method: "POST" }), onSuccess: refresh });
  const flag = useMutation({ mutationFn: (id: string) => api(`/api/answers/${id}/needs-correction`, { method: "POST" }), onSuccess: refresh });
  const approveAll = useMutation({ mutationFn: (inc: boolean) => api(`/api/answer-sheets/${sheetId}/approve-all`, { body: { include_flagged: inc } }), onSuccess: refresh });
  const approveExam = useMutation({
    mutationFn: (inc: boolean) => api(`/api/answer-sheets/exam/${examId}/approve-all`, { body: { include_flagged: inc } }),
    onSuccess: (data: any) => {
      refresh();
      alert(`Bulk approval complete! Approved ${data.total_approved} answers across ${data.sheets_count} sheets (skipped ${data.total_skipped} flagged).`);
    }
  });

  const reprocess = useMutation({
    mutationFn: () => api(`/api/answer-sheets/${sheetId}/process`, { method: "POST" }),
    onSuccess: () => { setConfirmRe(null); refresh(); }
  });

  const s = seg.data;
  const page = s?.pages?.[pageIdx];
  const det = page?.detection;

  return (
    <div>
      <PageTitle
        title="Segmentation review"
        sub="Inspect detected question markers, crop boundaries, OCR and confidence. Only approved answers can be assigned."
      />
      <Card>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Examination"><ExamPicker value={examId} onChange={(v) => { setExamId(v); setSheetId(""); }} /></Field>
          <Field label="Answer sheet">
            <Select value={sheetId} onChange={(e) => { setSheetId(e.target.value); setPageIdx(0); }}>
              <option value="">Select sheet…</option>
              {sheets.data?.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.register_number || "unmapped"} — {x.original_filename} ({x.processing_status})
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {examId && (
          <div className="mt-3 flex items-center justify-between border-t pt-3">
            <span className="text-xs text-slate-500">Need to approve all verified segments for this whole exam at once?</span>
            <Button
              variant="secondary"
              disabled={approveExam.isPending || !sheets.data?.length}
              onClick={() => approveExam.mutate(false)}
            >
              {approveExam.isPending ? "Approving…" : "Approve all valid answers in exam"}
            </Button>
          </div>
        )}
      </Card>

      {!sheetId ? (
        <div className="mt-6"><Empty title="Choose an answer sheet to review" /></div>
      ) : seg.isLoading ? (
        <div className="mt-6"><Spinner /></div>
      ) : seg.error ? (
        <div className="mt-6"><ErrorBox error={seg.error} /></div>
      ) : (
        <>
          <div className="mt-6 grid gap-5 xl:grid-cols-2">
            <Card
              title={<span>Page viewer <Badge>{s.processing_status}</Badge></span>}
              actions={
                <>
                  {(["original", "processed", "debug"] as const).map((v) => (
                    <Button key={v} variant={variant === v ? "primary" : "secondary"} onClick={() => setVariant(v)}>{v}</Button>
                  ))}
                </>
              }
            >
              {s.processing_status === "PROCESSING" ? (
                <Spinner label="Processing (OCR + segmentation)…" />
              ) : (
                <>
                  {s.pages.length > 1 && (
                    <div className="mb-2 flex gap-1">
                      {s.pages.map((p: any, i: number) => (
                        <Button key={p.id} variant={i === pageIdx ? "primary" : "secondary"} onClick={() => setPageIdx(i)}>
                          Page {p.page_number}
                        </Button>
                      ))}
                    </div>
                  )}
                  {page && (
                    <ImageViewer
                      key={`${page.id}-${variant}`}
                      src={`/api/answer-pages/${page.id}/image?variant=${variant}`}
                      height="60vh"
                      alt={`Page ${page.page_number} (${variant})`}
                    />
                  )}
                  {variant === "debug" && (
                    <p className="mt-2 text-xs text-slate-500">
                      Red = detected markers · green = crop boundaries · orange = rejected candidates. Deskew angle {page?.deskew_angle ?? 0}°.
                    </p>
                  )}
                  {det && (
                    <div className="mt-3 text-xs text-slate-600">
                      <p><b>Detected markers:</b> {det.markers.map((m: any) => `Q${m.question_number} (${Math.round(m.confidence * 100)}%, y=${m.y})`).join(", ") || "none"}</p>
                      {det.rejected?.length > 0 && <p className="mt-1"><b>Rejected:</b> {det.rejected.map((r: any) => `“${r.text}” – ${r.reason}`).join("; ")}</p>}
                    </div>
                  )}
                </>
              )}
              {s.processing_message && <p className="mt-2 rounded bg-amber-50 p-2 text-xs text-amber-800">{s.processing_message}</p>}
            </Card>

            <Card
              title="Segmented answers"
              actions={
                <>
                  <Button variant="secondary" onClick={() => approveAll.mutate(false)} disabled={approveAll.isPending}>
                    Approve all on this sheet
                  </Button>
                  <Button variant="ghost" onClick={() => setConfirmRe(true)}>
                    Re-run processing
                  </Button>
                </>
              }
            >
              {approveAll.data && (
                <p className="mb-2 text-xs text-slate-500">
                  Approved {approveAll.data.approved}, skipped {approveAll.data.skipped} (flagged answers need individual approval).
                </p>
              )}
              {(approve.error || flag.error || reprocess.error || approveExam.error) && (
                <ErrorBox error={approve.error || flag.error || reprocess.error || approveExam.error} />
              )}
              <div className="space-y-4">
                {s.answers.map((a: any) => (
                  <div key={a.id} className="rounded-lg border p-3">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <b>Q{a.question_number}</b>
                      <Badge>{a.segmentation_status}</Badge>
                      {a.segmentation_label && <Badge>{a.segmentation_label}</Badge>}
                      <span className="text-xs text-slate-500">
                        seg {a.segmentation_confidence != null ? Math.round(a.segmentation_confidence * 100) : 0}% · OCR <Badge>{a.ocr_status}</Badge> {a.ocr_confidence ?? ""}
                      </span>
                    </div>
                    {a.has_image ? (
                      <ImageViewer
                        key={`${a.id}-${a.updated_at || Date.now()}`}
                        src={`/api/answers/${a.id}/image?v=${a.updated_at ? new Date(a.updated_at).getTime() : Date.now()}`}
                        height="160px"
                        alt={`Q${a.question_number} crop`}
                      />
                    ) : (
                      <p className="rounded bg-red-50 p-3 text-sm text-red-700">{a.meta?.reason || "No crop"} — use manual correction.</p>
                    )}
                    {a.extracted_text && <p className="mt-2 line-clamp-3 text-xs text-slate-600">{a.extracted_text}</p>}
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button
                        disabled={!a.has_image || a.segmentation_status === "VERIFIED" || approve.isPending}
                        onClick={() => approve.mutate(a.id)}
                      >
                        {a.segmentation_status === "VERIFIED" ? "Approved" : "Approve"}
                      </Button>
                      <Button variant="secondary" onClick={() => flag.mutate(a.id)}>Mark for correction</Button>
                      <Button variant="secondary" onClick={() => setManual(a)}>Correct manually</Button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
          {manual && <ManualModal answer={manual} sheet={s} onClose={() => setManual(null)} onDone={() => { setManual(null); refresh(); }} />}
          {confirmRe && (
            <Confirm
              message="Re-run automatic segmentation for this sheet? Existing crops are replaced (blocked if any answer is already assigned or evaluated)."
              onCancel={() => setConfirmRe(null)}
              onConfirm={() => reprocess.mutate()}
            />
          )}
        </>
      )}
    </div>
  );
}

function ManualModal({ answer, sheet, onClose, onDone }: { answer: any; sheet: any; onClose: () => void; onDone: () => void }) {
  // Find initial page if this answer was already mapped to a specific page
  const matchingPage = answer.answer_page_id
    ? sheet.pages.find((p: any) => p.id === answer.answer_page_id)
    : null;
  const [pageNo, setPageNo] = useState(matchingPage?.page_number || 1);
  const pg = sheet.pages.find((p: any) => p.page_number === pageNo) || sheet.pages[0];

  const containerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  // Authenticated image loading using JWT
  const [variant, setVariant] = useState<"processed" | "original">("processed");
  const imagePath = pg ? `/api/answer-pages/${pg.id}/image?variant=${variant}` : null;
  const { url: imageUrl, error: imageError } = useAuthImage(imagePath);

  // View state
  const [fullscreen, setFullscreen] = useState(true);
  const [zoomMode, setZoomMode] = useState<"fit-width" | "fit-screen" | "custom">("fit-width");
  const [zoomLevel, setZoomLevel] = useState(100);

  // Crop frame state as percentages (0 to 100)
  const qNum = answer.question_number || 1;
  const defaultY = Math.min(72, Math.max(5, (qNum - 1) * 22 + 6));
  const [crop, setCrop] = useState<{ x: number; y: number; w: number; h: number }>({
    x: 4,
    y: defaultY,
    w: 92,
    h: 25,
  });

  const [ocrText, setOcrText] = useState(answer.extracted_text || answer.ocr_text || answer.corrected_text || "");

  const [dragState, setDragState] = useState<{
    mode: "move" | "nw" | "ne" | "sw" | "se" | "n" | "s" | "w" | "e" | "draw";
    startX: number;
    startY: number;
    initialCrop: { x: number; y: number; w: number; h: number };
  } | null>(null);

  // Close on Escape key
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  // Update live preview canvas whenever crop, page, or variant changes
  const updatePreview = () => {
    if (!imgRef.current || !previewCanvasRef.current) return;
    const canvas = previewCanvasRef.current;
    const img = imgRef.current;
    if (!img.complete || img.naturalWidth === 0 || img.naturalHeight === 0) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const sx = (crop.x / 100) * img.naturalWidth;
    const sy = (crop.y / 100) * img.naturalHeight;
    const sw = Math.max(1, (crop.w / 100) * img.naturalWidth);
    const sh = Math.max(1, (crop.h / 100) * img.naturalHeight);

    const parentW = canvas.parentElement?.clientWidth || 280;
    const targetW = Math.max(200, parentW);
    const targetH = Math.max(70, Math.min(260, Math.round(targetW * (sh / sw))));

    canvas.width = targetW;
    canvas.height = targetH;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    try {
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    } catch {
      // Ignored if tainted
    }
  };

  useEffect(() => {
    updatePreview();
  }, [crop, pageNo, variant, imageUrl]);

  const startDrag = (e: React.MouseEvent, mode: "move" | "nw" | "ne" | "sw" | "se" | "n" | "s" | "w" | "e" | "draw") => {
    e.preventDefault();
    e.stopPropagation();
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const mouseX = ((e.clientX - rect.left) / rect.width) * 100;
    const mouseY = ((e.clientY - rect.top) / rect.height) * 100;

    if (mode === "draw") {
      const initial = { x: Math.max(0, Math.min(98, mouseX)), y: Math.max(0, Math.min(98, mouseY)), w: 2, h: 2 };
      setCrop(initial);
      setDragState({ mode: "draw", startX: mouseX, startY: mouseY, initialCrop: initial });
    } else {
      setDragState({ mode, startX: mouseX, startY: mouseY, initialCrop: { ...crop } });
    }
  };

  useEffect(() => {
    if (!dragState) return;

    const onMouseMove = (e: MouseEvent) => {
      if (!containerRef.current || !dragState) return;
      const rect = containerRef.current.getBoundingClientRect();
      const currentX = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
      const currentY = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
      const dx = currentX - dragState.startX;
      const dy = currentY - dragState.startY;
      const init = dragState.initialCrop;

      setCrop(() => {
        let x = init.x;
        let y = init.y;
        let w = init.w;
        let h = init.h;

        if (dragState.mode === "draw") {
          x = Math.min(dragState.startX, currentX);
          y = Math.min(dragState.startY, currentY);
          w = Math.max(3, Math.abs(currentX - dragState.startX));
          h = Math.max(3, Math.abs(currentY - dragState.startY));
        } else if (dragState.mode === "move") {
          x = Math.max(0, Math.min(100 - init.w, init.x + dx));
          y = Math.max(0, Math.min(100 - init.h, init.y + dy));
        } else {
          // Resizing handles
          if (dragState.mode.includes("s")) {
            h = Math.max(3, Math.min(100 - init.y, init.h + dy));
          }
          if (dragState.mode.includes("n")) {
            const nextY = Math.max(0, Math.min(init.y + init.h - 3, init.y + dy));
            h = init.h + (init.y - nextY);
            y = nextY;
          }
          if (dragState.mode.includes("e")) {
            w = Math.max(3, Math.min(100 - init.x, init.w + dx));
          }
          if (dragState.mode.includes("w")) {
            const nextX = Math.max(0, Math.min(init.x + init.w - 3, init.x + dx));
            w = init.w + (init.x - nextX);
            x = nextX;
          }
        }
        return {
          x: Math.round(x * 10) / 10,
          y: Math.round(y * 10) / 10,
          w: Math.round(w * 10) / 10,
          h: Math.round(h * 10) / 10,
        };
      });
    };

    const onMouseUp = () => setDragState(null);

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [dragState]);

  // Convert percentages to pixel boundaries based on original image
  const naturalH = imgRef.current?.naturalHeight || pg?.height || 1400;
  const naturalW = imgRef.current?.naturalWidth || pg?.width || 1000;
  const pixelY0 = Math.round((crop.y / 100) * naturalH);
  const pixelY1 = Math.round(((crop.y + crop.h) / 100) * naturalH);
  const pixelX0 = Math.round((crop.x / 100) * naturalW);
  const pixelX1 = Math.round(((crop.x + crop.w) / 100) * naturalW);

  const m = useMutation({
    mutationFn: () =>
      api(`/api/answers/${answer.id}/segmentation`, {
        method: "PUT",
        body: {
          regions: [
            {
              page_number: pageNo,
              y_start: pixelY0,
              y_end: pixelY1,
              x_start: pixelX0,
              x_end: pixelX1,
            },
          ],
          ocr_text: ocrText.trim() || undefined,
        },
      }),
    onSuccess: onDone,
  });

  const applyPreset = (preset: "full" | "top13" | "mid13" | "bot13" | "topHalf" | "botHalf") => {
    if (preset === "full") {
      setCrop((c) => ({ ...c, x: 2, w: 96 }));
    } else if (preset === "top13") {
      setCrop({ x: 2, y: 5, w: 96, h: 28 });
    } else if (preset === "mid13") {
      setCrop({ x: 2, y: 35, w: 96, h: 28 });
    } else if (preset === "bot13") {
      setCrop({ x: 2, y: 65, w: 96, h: 28 });
    } else if (preset === "topHalf") {
      setCrop({ x: 2, y: 5, w: 96, h: 44 });
    } else if (preset === "botHalf") {
      setCrop({ x: 2, y: 50, w: 96, h: 44 });
    }
  };

  const nudge = (type: "up" | "down" | "expand" | "shrink") => {
    setCrop((prev) => {
      let { x, y, w, h } = prev;
      if (type === "up") y = Math.max(0, y - 3);
      if (type === "down") y = Math.min(100 - h, y + 3);
      if (type === "expand") {
        const dh = 4;
        y = Math.max(0, y - dh / 2);
        h = Math.min(100 - y, h + dh);
      }
      if (type === "shrink") {
        const dh = 4;
        h = Math.max(4, h - dh);
        y = Math.min(100 - h, y + dh / 2);
      }
      return {
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
        w: Math.round(w * 10) / 10,
        h: Math.round(h * 10) / 10,
      };
    });
  };

  const zoomIn = () => {
    setZoomMode("custom");
    setZoomLevel((z) => Math.min(250, z + 20));
  };

  const zoomOut = () => {
    setZoomMode("custom");
    setZoomLevel((z) => Math.max(40, z - 20));
  };

  const getImageStyle = () => {
    if (zoomMode === "fit-screen") {
      return {
        maxHeight: "calc(100vh - 120px)",
        maxWidth: "calc(100vw - 380px)",
        width: "auto",
        height: "auto",
        display: "block",
      };
    }
    if (zoomMode === "fit-width") {
      return {
        width: "min(1150px, calc(100vw - 380px))",
        minWidth: "650px",
        height: "auto",
        display: "block",
      };
    }
    return {
      width: `${Math.round(950 * (zoomLevel / 100))}px`,
      maxWidth: "none",
      height: "auto",
      display: "block",
    };
  };

  return (
    <div
      className={
        fullscreen
          ? "fixed inset-0 z-50 flex flex-col bg-slate-900 text-slate-100 animate-in fade-in duration-150"
          : "fixed inset-4 md:inset-8 z-50 flex flex-col bg-slate-900 text-slate-100 rounded-xl shadow-2xl border border-slate-700 overflow-hidden animate-in fade-in duration-150"
      }
      role="dialog"
      aria-modal="true"
      aria-label={`Visual Crop - Question ${answer.question_number}`}
    >
      {/* Top Studio Toolbar */}
      <header className="flex h-14 shrink-0 flex-wrap items-center justify-between border-b border-slate-700 bg-slate-800 px-4 gap-2">
        {/* Left: Info & Page Navigation */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-7 items-center rounded-md bg-emerald-600 px-2.5 text-xs font-bold text-white shadow-sm">
              Q{answer.question_number}
            </span>
            <span className="font-semibold text-slate-200 text-sm hidden sm:inline">
              Visual Question Crop
            </span>
          </div>

          {sheet.pages.length > 1 && (
            <div className="flex items-center gap-1 border-l border-slate-700 pl-3">
              <span className="text-xs text-slate-400">Page:</span>
              {sheet.pages.map((p: any) => (
                <button
                  key={p.id}
                  onClick={() => setPageNo(p.page_number)}
                  className={`h-7 px-2.5 text-xs font-medium rounded transition ${
                    p.page_number === pageNo
                      ? "bg-emerald-500 text-white font-bold"
                      : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                  }`}
                >
                  P{p.page_number}
                </button>
              ))}
            </div>
          )}

          {/* Variant Selector */}
          <div className="hidden md:flex items-center gap-1 border-l border-slate-700 pl-3 text-xs">
            <button
              onClick={() => setVariant("processed")}
              className={`h-7 px-2.5 rounded font-medium transition ${
                variant === "processed"
                  ? "bg-slate-700 text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Processed
            </button>
            <button
              onClick={() => setVariant("original")}
              className={`h-7 px-2.5 rounded font-medium transition ${
                variant === "original"
                  ? "bg-slate-700 text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Original
            </button>
          </div>
        </div>

        {/* Center: View & Zoom Controls */}
        <div className="flex items-center gap-1.5 bg-slate-800/80 rounded-lg p-1 border border-slate-700 text-xs">
          <button
            onClick={() => setZoomMode("fit-width")}
            title="Fit image to comfortable readable width (scrolling vertically)"
            className={`h-7 px-2.5 rounded font-medium transition ${
              zoomMode === "fit-width"
                ? "bg-emerald-600 text-white shadow"
                : "text-slate-300 hover:bg-slate-700"
            }`}
          >
            Fit Width (Readable)
          </button>
          <button
            onClick={() => setZoomMode("fit-screen")}
            title="Fit entire page in view without scrolling"
            className={`h-7 px-2.5 rounded font-medium transition ${
              zoomMode === "fit-screen"
                ? "bg-emerald-600 text-white shadow"
                : "text-slate-300 hover:bg-slate-700"
            }`}
          >
            Fit Screen
          </button>
          <div className="h-4 w-px bg-slate-700 mx-1" />
          <button
            onClick={zoomOut}
            title="Zoom out"
            className="h-7 w-7 flex items-center justify-center rounded text-slate-300 hover:bg-slate-700"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className="w-12 text-center text-[11px] font-mono text-slate-300">
            {zoomMode === "custom" ? `${zoomLevel}%` : zoomMode === "fit-width" ? "Auto" : "Fit"}
          </span>
          <button
            onClick={zoomIn}
            title="Zoom in"
            className="h-7 w-7 flex items-center justify-center rounded text-slate-300 hover:bg-slate-700"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Right: Quick Actions & Close */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setFullscreen((f) => !f)}
            title={fullscreen ? "Restore windowed view" : "Maximize to full screen"}
            className="h-8 w-8 flex items-center justify-center rounded-md bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white transition border border-slate-700"
          >
            {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
          <button
            onClick={onClose}
            title="Close (Esc)"
            className="h-8 w-8 flex items-center justify-center rounded-md bg-slate-800 text-slate-400 hover:bg-red-900/60 hover:text-red-300 transition border border-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Studio Body: Canvas + Right Side Panel */}
      <div className="flex flex-1 overflow-hidden min-h-0 bg-slate-950">
        {/* Document Canvas Workspace */}
        <div className="flex-1 overflow-auto p-4 md:p-8 flex justify-center items-start select-none relative">
          {!imageUrl && !imageError && (
            <div className="flex h-[520px] w-[800px] flex-col items-center justify-center rounded-xl border border-slate-800 bg-slate-900/80 text-slate-400 shadow-xl">
              <Spinner label={`Loading Page ${pageNo} (${variant}) with authentication…`} />
            </div>
          )}

          {imageError && (
            <div className="flex h-[320px] w-[600px] flex-col items-center justify-center rounded-xl border border-red-800/60 bg-slate-900/90 p-6 text-center shadow-xl">
              <p className="text-sm font-semibold text-red-400">Unable to load page image</p>
              <p className="mt-1 text-xs text-slate-400">{imageError}</p>
            </div>
          )}

          {imageUrl && (
            <div
              ref={containerRef}
              onMouseDown={(e) => startDrag(e, "draw")}
              className="relative inline-block cursor-crosshair overflow-hidden rounded-md shadow-2xl bg-white"
              style={{ touchAction: "none" }}
            >
              <img
                ref={imgRef}
                src={imageUrl}
                alt={`Page ${pageNo}`}
                onLoad={updatePreview}
                style={getImageStyle()}
                className="pointer-events-none block select-none"
                draggable={false}
              />

            {/* Interactive Crop Frame Overlay */}
            <div
              onMouseDown={(e) => startDrag(e, "move")}
              className="absolute cursor-move border-2 border-emerald-400 bg-emerald-400/10 shadow-[0_0_0_9999px_rgba(0,0,0,0.65)] transition-shadow"
              style={{
                top: `${crop.y}%`,
                left: `${crop.x}%`,
                width: `${crop.w}%`,
                height: `${crop.h}%`,
              }}
            >
              {/* Rule of thirds grid lines */}
              <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                <div className="border-r border-b border-emerald-300/30"></div>
                <div className="border-r border-b border-emerald-300/30"></div>
                <div className="border-b border-emerald-300/30"></div>
                <div className="border-r border-b border-emerald-300/30"></div>
                <div className="border-r border-b border-emerald-300/30"></div>
                <div className="border-b border-emerald-300/30"></div>
                <div className="border-r border-b border-emerald-300/30"></div>
                <div className="border-r border-b border-emerald-300/30"></div>
                <div></div>
              </div>

              {/* Title Badge on top of frame */}
              <div className="pointer-events-none absolute -top-7 left-0 flex items-center gap-1.5 rounded-md bg-emerald-600 px-2 py-0.5 text-xs font-bold text-white shadow-lg">
                <span>Q{answer.question_number} Frame</span>
                <span className="font-normal opacity-90">({pixelY1 - pixelY0}px)</span>
              </div>

              {/* Corner Handles */}
              <div
                onMouseDown={(e) => startDrag(e, "nw")}
                title="Resize top-left"
                className="absolute -top-2 -left-2 h-4 w-4 cursor-nwse-resize rounded-full border-2 border-emerald-600 bg-white shadow-lg transition-transform hover:scale-125"
              />
              <div
                onMouseDown={(e) => startDrag(e, "ne")}
                title="Resize top-right"
                className="absolute -top-2 -right-2 h-4 w-4 cursor-nesw-resize rounded-full border-2 border-emerald-600 bg-white shadow-lg transition-transform hover:scale-125"
              />
              <div
                onMouseDown={(e) => startDrag(e, "sw")}
                title="Resize bottom-left"
                className="absolute -bottom-2 -left-2 h-4 w-4 cursor-nesw-resize rounded-full border-2 border-emerald-600 bg-white shadow-lg transition-transform hover:scale-125"
              />
              <div
                onMouseDown={(e) => startDrag(e, "se")}
                title="Resize bottom-right"
                className="absolute -bottom-2 -right-2 h-4 w-4 cursor-nwse-resize rounded-full border-2 border-emerald-600 bg-white shadow-lg transition-transform hover:scale-125"
              />

              {/* Edge Handles */}
              <div
                onMouseDown={(e) => startDrag(e, "n")}
                title="Resize top"
                className="absolute -top-1.5 left-1/2 h-3 w-12 -translate-x-1/2 cursor-ns-resize rounded-full border border-emerald-600 bg-emerald-400 shadow-md transition-transform hover:scale-110"
              />
              <div
                onMouseDown={(e) => startDrag(e, "s")}
                title="Resize bottom"
                className="absolute -bottom-1.5 left-1/2 h-3 w-12 -translate-x-1/2 cursor-ns-resize rounded-full border border-emerald-600 bg-emerald-400 shadow-md transition-transform hover:scale-110"
              />
              <div
                onMouseDown={(e) => startDrag(e, "w")}
                title="Resize left"
                className="absolute top-1/2 -left-1.5 h-12 w-3 -translate-y-1/2 cursor-ew-resize rounded-full border border-emerald-600 bg-emerald-400 shadow-md transition-transform hover:scale-110"
              />
              <div
                onMouseDown={(e) => startDrag(e, "e")}
                title="Resize right"
                className="absolute top-1/2 -right-1.5 h-12 w-3 -translate-y-1/2 cursor-ew-resize rounded-full border border-emerald-600 bg-emerald-400 shadow-md transition-transform hover:scale-110"
              />
            </div>
          </div>
          )}
        </div>

        {/* Right Side Control & Preview Panel */}
        <aside className="w-80 shrink-0 border-l border-slate-700 bg-slate-900 flex flex-col justify-between overflow-y-auto p-4 gap-4">
          <div className="space-y-4">
            {/* Live Snippet Preview */}
            <div className="rounded-lg border border-slate-700 bg-slate-950 p-3 shadow-sm">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-300">Live Crop Preview</span>
                <span className="text-[10px] text-emerald-400 font-mono">
                  {pixelY1 - pixelY0}px height
                </span>
              </div>
              <div className="flex items-center justify-center overflow-hidden rounded border border-slate-800 bg-slate-900 min-h-[90px]">
                <canvas ref={previewCanvasRef} className="block max-w-full h-auto rounded" />
              </div>
            </div>

            {/* Crop Boundary Metrics */}
            <div className="rounded-lg border border-slate-700 bg-slate-800/60 p-3 text-xs space-y-1.5">
              <div className="flex justify-between text-slate-400">
                <span>Page:</span>
                <span className="font-semibold text-slate-200">Page {pageNo}</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Vertical (Y):</span>
                <span className="font-semibold text-slate-200">{pixelY0}px → {pixelY1}px</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Horizontal (X):</span>
                <span className="font-semibold text-slate-200">{pixelX0}px → {pixelX1}px</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Dimensions:</span>
                <span className="font-semibold text-emerald-400">
                  {pixelX1 - pixelX0} × {pixelY1 - pixelY0} px
                </span>
              </div>
            </div>

            {/* Extracted Answer Text (Editable) */}
            <div className="rounded-lg border border-slate-700 bg-slate-800/60 p-3 space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">
                Extracted Text for AI
              </label>
              <textarea
                value={ocrText}
                onChange={(e) => setOcrText(e.target.value)}
                placeholder="OCR extracted text (leave empty to auto-extract with OCR on save)..."
                rows={3}
                className="w-full rounded border border-slate-700 bg-slate-900 p-2 text-xs text-slate-200 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />
              <p className="text-[10px] text-slate-400">
                If left blank, OCR will automatically read from the cropped area.
              </p>
            </div>

            {/* Quick Frame Presets */}
            <div>
              <p className="mb-2 text-xs font-semibold text-slate-300">Quick Presets</p>
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                <button
                  onClick={() => applyPreset("full")}
                  className="rounded bg-slate-800 px-2 py-1.5 text-left text-slate-300 hover:bg-slate-700 transition"
                >
                  Full Width
                </button>
                <button
                  onClick={() => applyPreset("top13")}
                  className="rounded bg-slate-800 px-2 py-1.5 text-left text-slate-300 hover:bg-slate-700 transition"
                >
                  Top 1/3
                </button>
                <button
                  onClick={() => applyPreset("mid13")}
                  className="rounded bg-slate-800 px-2 py-1.5 text-left text-slate-300 hover:bg-slate-700 transition"
                >
                  Middle 1/3
                </button>
                <button
                  onClick={() => applyPreset("bot13")}
                  className="rounded bg-slate-800 px-2 py-1.5 text-left text-slate-300 hover:bg-slate-700 transition"
                >
                  Bottom 1/3
                </button>
                <button
                  onClick={() => applyPreset("topHalf")}
                  className="rounded bg-slate-800 px-2 py-1.5 text-left text-slate-300 hover:bg-slate-700 transition"
                >
                  Top Half (1/2)
                </button>
                <button
                  onClick={() => applyPreset("botHalf")}
                  className="rounded bg-slate-800 px-2 py-1.5 text-left text-slate-300 hover:bg-slate-700 transition"
                >
                  Bottom Half
                </button>
              </div>
            </div>

            {/* Fine-Tuning Nudges */}
            <div>
              <p className="mb-2 text-xs font-semibold text-slate-300">Fine Adjustments</p>
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                <button
                  onClick={() => nudge("up")}
                  className="flex items-center justify-center gap-1 rounded bg-slate-800 px-2 py-1.5 text-slate-300 hover:bg-slate-700 transition"
                >
                  <ChevronUp className="h-3.5 w-3.5" /> Move Up
                </button>
                <button
                  onClick={() => nudge("down")}
                  className="flex items-center justify-center gap-1 rounded bg-slate-800 px-2 py-1.5 text-slate-300 hover:bg-slate-700 transition"
                >
                  <ChevronDown className="h-3.5 w-3.5" /> Move Down
                </button>
                <button
                  onClick={() => nudge("expand")}
                  className="flex items-center justify-center gap-1 rounded bg-slate-800 px-2 py-1.5 text-slate-300 hover:bg-slate-700 transition"
                >
                  <Plus className="h-3.5 w-3.5" /> Expand +
                </button>
                <button
                  onClick={() => nudge("shrink")}
                  className="flex items-center justify-center gap-1 rounded bg-slate-800 px-2 py-1.5 text-slate-300 hover:bg-slate-700 transition"
                >
                  <Minus className="h-3.5 w-3.5" /> Shrink −
                </button>
              </div>
            </div>

            {/* Quick Tips */}
            <div className="rounded border border-slate-700/60 bg-slate-800/80 p-2.5 text-[11px] text-slate-400 space-y-1">
              <p>• <b>Click & drag</b> anywhere on paper to draw a new frame.</p>
              <p>• <b>Drag inside</b> frame to move it up or down.</p>
              <p>• <b>Drag handles</b> on edges or corners to resize.</p>
            </div>
          </div>

          {/* Bottom Action Buttons */}
          <div className="border-t border-slate-700 pt-3 space-y-2">
            {m.error && <ErrorBox error={m.error} />}
            <button
              disabled={m.isPending || pixelY1 - pixelY0 <= 10}
              onClick={() => m.mutate()}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed transition"
            >
              <Check className="h-4 w-4" />
              {m.isPending ? "Cropping & re-OCRing…" : "Apply Crop Frame"}
            </button>
            <button
              onClick={onClose}
              className="w-full rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-700 transition"
            >
              Cancel
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}

export function Assignments() {
  const qc = useQueryClient();
  const [examId, setExamId] = useState("");
  const [facultyId, setFacultyId] = useState("");
  const [qn, setQn] = useState("");
  const [reassign, setReassign] = useState<any | null>(null);
  const [target, setTarget] = useState("");
  const params = new URLSearchParams({ ...(examId && { exam_id: examId }), ...(facultyId && { faculty_id: facultyId }), ...(qn && { question_number: qn }) });
  const list = useQuery({ queryKey: ["assignments", params.toString()], queryFn: () => api<any[]>(`/api/assignments?${params}`) });
  const wl = useQuery({ queryKey: ["workload", examId], queryFn: () => api<any[]>(`/api/assignments/workload${examId ? `?exam_id=${examId}` : ""}`) });
  const un = useQuery({ queryKey: ["unassigned", examId], queryFn: () => api<any[]>(`/api/assignments/unassigned?exam_id=${examId}`), enabled: !!examId });
  const faculty = useQuery({ queryKey: ["faculty"], queryFn: () => api<any[]>("/api/faculty") });
  const refresh = () => ["assignments", "workload", "unassigned", "faculty"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const auto = useMutation({ mutationFn: () => api("/api/assignments/auto-assign", { body: { exam_id: examId } }), onSuccess: refresh });
  const re = useMutation({ mutationFn: () => api(`/api/assignments/${reassign.id}/reassign`, { body: { faculty_id: target || null } }), onSuccess: () => { setReassign(null); setTarget(""); refresh(); } });
  return <div><PageTitle title="Question-level assignments" sub="Each answer (not the whole paper) is assigned to an eligible, available faculty member with spare capacity." />
    <Card><div className="flex flex-wrap items-end gap-3"><div className="w-72"><Field label="Examination"><ExamPicker value={examId} onChange={setExamId} /></Field></div>
      <Button disabled={!examId || auto.isPending} onClick={() => auto.mutate()}>{auto.isPending ? "Assigning…" : "Run automatic assignment"}</Button></div>
      {auto.error && <div className="mt-3"><ErrorBox error={auto.error} /></div>}
      {auto.data && <div className="mt-3 rounded-md bg-slate-50 p-3 text-sm"><p>Assigned <b>{auto.data.assigned}</b> answers; <b>{auto.data.unassigned.length}</b> could not be assigned{auto.data.message ? ` (${auto.data.message})` : ""}.</p>
        {auto.data.unassigned.slice(0, 5).map((u: any) => <p key={u.answer_id} className="text-xs text-amber-700">• {u.reason}</p>)}
        {auto.data.skipped_faculty.map((f: any, i: number) => <p key={i} className="text-xs text-slate-500">• {f.faculty}: {f.reason}</p>)}</div>}</Card>
    <div className="mt-6 grid gap-5 lg:grid-cols-3"><Card title="Faculty workload">{wl.isLoading ? <Spinner /> : <Table head={["Faculty", "Active", "Done", "Capacity"]}>{wl.data?.map((w) => <tr key={w.faculty_id}><Td>{w.name}</Td><Td>{w.active}</Td><Td>{w.completed}</Td><Td>{w.capacity ?? "–"}{w.available === false && " (unavailable)"}</Td></tr>)}</Table>}</Card>
      <Card className="lg:col-span-2" title={`Not assigned${examId ? ` (${un.data?.length ?? 0})` : ""}`}>{!examId ? <p className="text-sm text-slate-500">Select an examination.</p> : !un.data?.length ? <p className="text-sm text-slate-500">Everything is assigned.</p> :
        <Table head={["Student", "Q", "Reason"]}>{un.data.map((u) => <tr key={u.answer_id}><Td>{u.register_number}</Td><Td>Q{u.question_number}</Td><Td className="text-xs">{u.reason}</Td></tr>)}</Table>}</Card></div>
    <Card className="mt-6" title="Assignments" actions={<><Select aria-label="Faculty filter" value={facultyId} onChange={(e) => setFacultyId(e.target.value)}><option value="">All faculty</option>{faculty.data?.map((f) => <option key={f.id} value={f.id}>{f.full_name}</option>)}</Select>
      <Input aria-label="Question filter" className="w-24" placeholder="Q #" value={qn} onChange={(e) => setQn(e.target.value)} /></>}>
      {list.isLoading ? <Spinner /> : list.error ? <ErrorBox error={list.error} /> : !list.data?.length ? <Empty title="No assignments yet" /> :
        <Table head={["Student", "Q", "Faculty", "Status", "Assigned", ""]}>{list.data.map((a) => <tr key={a.id}><Td>{a.register_number}</Td><Td>Q{a.question_number}</Td><Td>{a.faculty_name}</Td><Td><Badge>{a.status}</Badge></Td>
          <Td>{new Date(a.assigned_at).toLocaleString()}</Td><Td>{(a.status === "ASSIGNED" || a.status === "IN_PROGRESS") && <Button variant="ghost" onClick={() => setReassign(a)}>Reassign</Button>}</Td></tr>)}</Table>}</Card>
    {reassign && <Modal title={`Reassign Question ${reassign.question_number} (all students)`} onClose={() => setReassign(null)}>
      <p className="mb-3 text-xs text-slate-500">All answers for Question {reassign.question_number} in this examination will be reassigned to the selected faculty member to ensure question-wise consistency.</p>
      <Select value={target} onChange={(e) => setTarget(e.target.value)}><option value="">Automatic (lowest workload)</option>{faculty.data?.filter((f) => f.id !== reassign.faculty_id).map((f) => <option key={f.id} value={f.id}>{f.full_name} ({f.current_assignment_count}/{f.max_active_assignments})</option>)}</Select>
      {re.error && <div className="mt-2"><ErrorBox error={re.error} /></div>}
      <div className="mt-4 flex justify-end gap-2"><Button variant="secondary" onClick={() => setReassign(null)}>Cancel</Button><Button disabled={re.isPending} onClick={() => re.mutate()}>Reassign</Button></div></Modal>}
  </div>;
}
