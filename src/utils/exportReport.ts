import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { EvaluationRun } from '../types';

function csvCell(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportRunCsv(run: EvaluationRun): void {
  const headers = [
    'Run ID',
    'Timestamp',
    'Type',
    'Task Category',
    'Question',
    'Provider',
    'Model',
    'Prompt Version',
    'Status',
    'Overall Score',
    'Relevance',
    'Factual Correctness',
    'Faithfulness',
    'Completeness',
    'Hallucination Risk',
    'Semantic Similarity',
    'Human Review Score',
    'Latency (ms)',
    'Input Tokens',
    'Output Tokens',
    'Total Tokens',
    'Estimated Cost (USD)',
    'Evaluation Method',
    'Answer',
    'Error',
  ];

  const rows = run.responses.map((resp) => {
    const metricVal = (key: string) => {
      const m = resp.evaluation?.metrics.find((x) => x.key === key);
      if (!m) return '';
      if (m.status !== 'scored' || m.score === null) return m.status;
      return m.score;
    };
    return [
      run.id,
      run.createdAt,
      run.type,
      run.taskCategory,
      run.prompt,
      resp.providerId,
      resp.modelId,
      resp.promptVersionLabel ?? '',
      resp.status,
      resp.evaluation?.overallScore ?? '',
      metricVal('relevance'),
      metricVal('factualCorrectness'),
      metricVal('faithfulness'),
      metricVal('completeness'),
      metricVal('hallucinationRisk'),
      metricVal('semanticSimilarity'),
      resp.evaluation?.humanReview?.score ?? '',
      resp.latencyMs,
      resp.usage.inputTokens ?? '',
      resp.usage.outputTokens ?? '',
      resp.usage.totalTokens ?? '',
      resp.estimatedCostUsd ?? '',
      resp.evaluation ? 'deterministic_rubric' : '',
      resp.text,
      resp.errorMessage ?? '',
    ];
  });

  const csv = [headers.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `evalforge-${run.type}-${run.id.slice(0, 8)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportAllRunsCsv(runs: EvaluationRun[]): void {
  const headers = [
    'Run ID',
    'Timestamp',
    'Type',
    'Category',
    'Question',
    'Provider',
    'Model',
    'Status',
    'Overall Score',
    'Latency (ms)',
    'Total Tokens',
    'Estimated Cost (USD)',
  ];
  const rows: unknown[][] = [];
  for (const run of runs) {
    for (const r of run.responses) {
      rows.push([
        run.id,
        run.createdAt,
        run.type,
        run.taskCategory,
        run.prompt,
        r.providerId,
        r.modelId,
        r.status,
        r.evaluation?.overallScore ?? '',
        r.latencyMs,
        r.usage.totalTokens ?? '',
        r.estimatedCostUsd ?? '',
      ]);
    }
  }
  const csv = [headers.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `evalforge-history-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportRunPdf(run: EvaluationRun): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const margin = 40;
  const pageWidth = doc.internal.pageSize.getWidth();
  const maxWidth = pageWidth - margin * 2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(20, 25, 35);
  doc.text('EvalForge AI Evaluation Report', margin, 52);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(82, 94, 112);
  doc.text(
    `Run ID: ${run.id}  |  Type: ${run.type}  |  Date: ${new Date(run.createdAt).toLocaleString()}`,
    margin,
    70
  );

  doc.setDrawColor(220, 225, 233);
  doc.line(margin, 82, pageWidth - margin, 82);

  let y = 104;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(20, 25, 35);
  doc.text('Evaluated question', margin, y);
  y += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const qLines = doc.splitTextToSize(run.prompt, maxWidth) as string[];
  doc.text(qLines, margin, y);
  y += qLines.length * 13 + 18;

  const summaryRows = run.responses.map((r) => {
    const mScore = (key: string) => {
      const m = r.evaluation?.metrics.find((x) => x.key === key);
      if (!m) return '—';
      return m.status === 'scored' && m.score !== null ? `${m.score}` : m.status;
    };
    return [
      r.displayName,
      r.status,
      r.evaluation?.overallScore !== null && r.evaluation?.overallScore !== undefined
        ? `${r.evaluation.overallScore}`
        : '—',
      mScore('relevance'),
      mScore('factualCorrectness'),
      mScore('faithfulness'),
      mScore('hallucinationRisk'),
      `${r.latencyMs} ms`,
      r.usage.totalTokens ?? '—',
      r.estimatedCostUsd !== null ? `$${r.estimatedCostUsd.toFixed(5)}` : '—',
    ];
  });

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['Model', 'Status', 'Overall', 'Rel.', 'Fact.', 'Faith.', 'Halluc. risk', 'Latency', 'Tokens', 'Est. cost']],
    body: summaryRows,
    styles: { fontSize: 8, cellPadding: 5, textColor: [20, 25, 35] },
    headStyles: { fillColor: [30, 79, 214], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 249, 251] },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y + 60) + 24;

  if (run.evidence.length > 0) {
    if (y > 680) {
      doc.addPage();
      y = 50;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Supporting evidence', margin, y);
    y += 14;
    const evRows = run.evidence.map((e) => [e.id, e.title, e.url || e.documentName || '—', e.retrievedAt.slice(0, 19)]);
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['ID', 'Title', 'Source', 'Retrieved']],
      body: evRows,
      styles: { fontSize: 7.5, cellPadding: 4 },
      headStyles: { fillColor: [241, 243, 246], textColor: [20, 25, 35] },
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y + 40) + 24;
  }

  for (const r of run.responses) {
    if (y > 680) {
      doc.addPage();
      y = 50;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(20, 25, 35);
    doc.text(`${r.displayName} (${r.providerId})`, margin, y);
    y += 14;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(55, 65, 81);
    const bodyText = r.status === 'error' ? `Error: ${r.errorMessage}` : r.text || 'Empty response';
    const lines = doc.splitTextToSize(bodyText.slice(0, 1800), maxWidth) as string[];
    const limited = lines.slice(0, 24);
    doc.text(limited, margin, y);
    y += limited.length * 12 + 12;

    if (r.evaluation?.summary) {
      const sLines = doc.splitTextToSize(`Evaluation summary: ${r.evaluation.summary}`, maxWidth) as string[];
      doc.setTextColor(82, 94, 112);
      doc.text(sLines.slice(0, 6), margin, y);
      y += Math.min(sLines.length, 6) * 11 + 14;
    }
  }

  if (y > 690) {
    doc.addPage();
    y = 50;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(20, 25, 35);
  doc.text('Evaluation limitations', margin, y);
  y += 14;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(82, 94, 112);
  const limits = Array.from(
    new Set(run.responses.flatMap((r) => r.evaluation?.limitations ?? []))
  );
  if (limits.length === 0) {
    limits.push('Automated evaluation metrics are estimates and should be reviewed alongside primary evidence.');
  }
  for (const lim of limits.slice(0, 5)) {
    const lLines = doc.splitTextToSize(`- ${lim}`, maxWidth) as string[];
    doc.text(lLines, margin, y);
    y += lLines.length * 11 + 3;
  }

  doc.save(`evalforge-report-${run.id.slice(0, 8)}.pdf`);
}
