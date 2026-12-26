"""Deterministic, zero-cost evaluation engine ported directly to Python."""

from __future__ import annotations

import math
import re
from datetime import datetime, timezone
from typing import Any

STOPWORDS = frozenset(
    {
        "a", "an", "and", "are", "as", "at", "be", "been", "being", "by", "can", "could",
        "did", "do", "does", "for", "from", "get", "give", "had", "has", "have", "he",
        "her", "here", "hers", "him", "his", "how", "i", "if", "in", "into", "is", "it",
        "its", "just", "like", "list", "make", "me", "more", "most", "my", "need", "no",
        "not", "of", "on", "or", "our", "out", "please", "provide", "put", "say", "see",
        "she", "should", "so", "some", "such", "tell", "than", "that", "the", "their",
        "them", "then", "there", "these", "they", "this", "those", "to", "too", "us",
        "use", "using", "very", "want", "was", "we", "were", "what", "when", "where",
        "which", "who", "whom", "why", "will", "with", "would", "write", "you", "your",
        "about", "also", "come", "comes", "each", "every", "few", "many", "much", "own",
        "same", "show", "still", "take", "together", "way", "ways", "well",
    }
)

LIST_NOUNS = (
    "ideas|ways|tips|steps|reasons|examples|items|recipes|points|pros|cons|questions|"
    "options|facts|methods|differences|benefits|features|meals|dinners|lunches|breakfasts|"
    "snacks|foods|dishes|tools|rules|principles|strategies|mistakes|challenges|causes|"
    "solutions|books|movies|places|frameworks|libraries|metrics|advantages|disadvantages"
)

_COUNT_RE = re.compile(rf"\b(\d{{1,2}})\s+(?:[a-z0-9,-]+\s+){{0,6}}(?:{LIST_NOUNS})\b", re.I)
_HEADING_NUM_RE = re.compile(r"^#{1,4}\s*(\d{1,2})[.)]\s+\S")
_LIST_NUM_RE = re.compile(r"^(\d{1,2})[.)]\s+\*{0,2}[A-Z]")
_TABLE_SEP_RE = re.compile(r"^\|[\s:|-]+\|$")
_CLEAN_CLOSE_RE = re.compile(r"""[.!?"')\]]\s*$|[*_`]{1,3}\s*$|---\s*$|\|\s*$""")
_NUM_RE = re.compile(r"\b\d+(?:\.\d+)?\b")
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+")
_STRIP_PREFIX_RE = re.compile(r"^[-*#\d.)\s]+")


def _clamp_score(value: float | int | None) -> int | None:
    if value is None or math.isnan(value):
        return None
    return round(min(100.0, max(0.0, float(value))))


def _stem(word: str) -> str:
    if len(word) <= 3:
        return word
    if word.endswith("ies") and len(word) > 4:
        return word[:-3] + "y"
    if word.endswith("ing") and len(word) > 5:
        return word[:-3]
    if word.endswith("ers") and len(word) > 5:
        return word[:-1]
    if word.endswith("es") and len(word) > 4 and not word.endswith("ses"):
        return word[:-2]
    if word.endswith("ed") and len(word) > 4:
        return word[:-2]
    if word.endswith("s") and not word.endswith("ss") and len(word) > 3:
        return word[:-1]
    return word


def _tokenize(text: str) -> list[str]:
    cleaned = text.lower()
    cleaned = re.sub(r"[`*_#>\[\]()|]", " ", cleaned)
    cleaned = re.sub(r"[-–—/]+", " ", cleaned)
    cleaned = re.sub(r"[^a-z0-9\s]", "", cleaned)
    return [t for t in cleaned.split() if t]


def _extract_content_tokens(text: str) -> list[str]:
    return [
        _stem(t)
        for t in _tokenize(text)
        if (t.isdigit() or len(t) >= 2) and t not in STOPWORDS
    ]


def _extract_unique_content_set(text: str) -> set[str]:
    return set(_extract_content_tokens(text))


def _extract_numbers(text: str) -> set[str]:
    return set(_NUM_RE.findall(text))


def _parse_requested_count(prompt: str) -> int | None:
    match = _COUNT_RE.search(prompt)
    if not match:
        return None
    n = int(match.group(1))
    return n if 2 <= n <= 30 else None


def _count_structured_items(answer: str) -> dict[str, int]:
    heading_nums: set[int] = set()
    list_nums: set[int] = set()
    table_data_rows = 0
    in_table = False
    saw_sep = False

    for raw_line in answer.split("\n"):
        line = raw_line.strip()
        hm = _HEADING_NUM_RE.match(line)
        if hm:
            heading_nums.add(int(hm.group(1)))
        lm = _LIST_NUM_RE.match(line)
        if lm:
            list_nums.add(int(lm.group(1)))
        if line.startswith("|") and line.endswith("|"):
            if _TABLE_SEP_RE.match(line):
                saw_sep = True
                in_table = True
            elif in_table and saw_sep:
                table_data_rows += 1
        elif in_table:
            in_table = False
            saw_sep = False

    max_count = max(len(heading_nums), table_data_rows, len(list_nums))
    return {
        "maxCount": max_count,
        "headingCount": len(heading_nums),
        "tableRows": table_data_rows,
        "listItems": len(list_nums),
    }


def _detect_truncation(answer: str) -> tuple[bool, str]:
    trimmed = answer.strip()
    tail = re.sub(r"\s+", " ", trimmed[-36:])
    if len(trimmed) < 40:
        return (False, tail)
    if trimmed.count("```") % 2 == 1:
        return (True, tail)
    if re.search(r"[:;,]\s*$", trimmed):
        return (True, tail)
    if not _CLEAN_CLOSE_RE.search(trimmed):
        if "\n" in trimmed or len(trimmed) > 100:
            return (True, tail)
    return (False, tail)


def _lexical_cosine_similarity(a: str, b: str) -> float | None:
    def build_vec(text: str) -> dict[str, float]:
        tokens = _extract_content_tokens(text)
        vec: dict[str, float] = {}
        for t in tokens:
            vec[t] = vec.get(t, 0.0) + 1.0
        for i in range(len(tokens) - 1):
            bg = f"{tokens[i]} {tokens[i + 1]}"
            vec[bg] = vec.get(bg, 0.0) + 1.5
        return vec

    vec_a = build_vec(a)
    vec_b = build_vec(b)
    if not vec_a or not vec_b:
        return None
    dot = sum(v * vec_b[k] for k, v in vec_a.items() if k in vec_b)
    norm_a = sum(v * v for v in vec_a.values())
    norm_b = sum(v * v for v in vec_b.values())
    if norm_a == 0 or norm_b == 0:
        return None
    return dot / (math.sqrt(norm_a) * math.sqrt(norm_b))


def _score_relevance(prompt: str, answer: str) -> dict[str, Any]:
    trimmed = answer.strip()
    if not trimmed:
        return {
            "key": "relevance",
            "label": "Relevance",
            "score": 0,
            "status": "scored",
            "explanation": "Model returned an empty response.",
            "method": "deterministic_rubric",
        }
    prompt_terms = sorted(_extract_unique_content_set(prompt))
    if not prompt_terms:
        return {
            "key": "relevance",
            "label": "Relevance",
            "score": None,
            "status": "inconclusive",
            "explanation": "Prompt contained too few content keywords to score deterministic overlap.",
            "method": "deterministic_rubric",
        }
    lower_ans = trimmed.lower()
    ans_set = _extract_unique_content_set(trimmed)
    matched = [t for t in prompt_terms if t in ans_set or t in lower_ans]
    missed = [t for t in prompt_terms if t not in matched]
    coverage = len(matched) / len(prompt_terms)
    note = (
        f" Missing: {', '.join(missed[:5])}."
        if missed
        else " All key prompt terms addressed."
    )
    return {
        "key": "relevance",
        "label": "Relevance",
        "score": _clamp_score(coverage * 100),
        "status": "scored",
        "explanation": f"Matched {len(matched)} of {len(prompt_terms)} key prompt terms.{note}",
        "method": "deterministic_rubric",
    }


def _score_completeness(prompt: str, answer: str) -> dict[str, Any]:
    trimmed = answer.strip()
    if not trimmed:
        return {
            "key": "completeness",
            "label": "Completeness",
            "score": 0,
            "status": "scored",
            "explanation": "Model returned an empty response.",
            "method": "deterministic_rubric",
        }
    req_count = _parse_requested_count(prompt)
    items = _count_structured_items(trimmed)
    truncated, tail = _detect_truncation(trimmed)
    word_count = len(trimmed.split())
    depth_ratio = min(1.0, word_count / (req_count * 28 if req_count else 40))

    parts: list[str] = []
    if req_count is not None:
        item_ratio = min(1.0, items["maxCount"] / req_count)
        item_points = item_ratio * 55
        if (
            items["tableRows"] >= req_count
            and items["headingCount"] > 0
            and items["headingCount"] < req_count
        ):
            item_points -= min(10, (req_count - items["headingCount"]) * 4)
            parts.append(
                f"Detected {items['tableRows']} summary rows and {items['headingCount']} detailed sections for {req_count} requested items"
            )
        else:
            parts.append(f"Detected {items['maxCount']} of {req_count} requested items")
        score = item_points + (0 if truncated else 30) + depth_ratio * 15
    else:
        has_structure = items["maxCount"] >= 2 or "\n" in trimmed
        score = (15 if truncated else 55) + depth_ratio * 30 + (15 if has_structure else 10)
        parts.append(f"{word_count} words")

    parts.append(f'appears cut off at "{tail}"' if truncated else "clean ending")
    return {
        "key": "completeness",
        "label": "Completeness",
        "score": _clamp_score(score),
        "status": "scored",
        "explanation": f"{'; '.join(parts)}.",
        "method": "deterministic_rubric",
    }


def _score_reference_overlap(answer: str, source_text: str, source_label: str) -> dict[str, Any]:
    ans_set = _extract_unique_content_set(answer)
    ref_set = _extract_unique_content_set(source_text)
    if not ans_set or not ref_set:
        return {
            "key": "factualCorrectness",
            "label": "Reference overlap",
            "score": None,
            "status": "inconclusive",
            "explanation": f"Insufficient content terms to compare against {source_label}.",
            "method": "deterministic_rubric",
        }
    hits = len(ans_set & ref_set)
    precision = hits / len(ans_set)
    recall = hits / len(ref_set)
    f1 = (2 * precision * recall) / (precision + recall) if (precision + recall) > 0 else 0.0
    ref_nums = _extract_numbers(source_text)
    ans_nums = _extract_numbers(answer)
    num_note = ""
    blended = f1
    if ref_nums:
        matched_nums = len(ref_nums & ans_nums)
        blended = f1 * 0.75 + (matched_nums / len(ref_nums)) * 0.25
        num_note = f" Numbers matched: {matched_nums}/{len(ref_nums)}."
    return {
        "key": "factualCorrectness",
        "label": "Reference overlap",
        "score": _clamp_score(blended * 100),
        "status": "scored",
        "explanation": (
            f"Token F1 vs {source_label}: {round(f1 * 100)}% "
            f"(precision {round(precision * 100)}%, recall {round(recall * 100)}%).{num_note}"
        ),
        "method": "deterministic_rubric",
    }


def _score_faithfulness(answer: str, evidence_text: str) -> dict[str, Any]:
    ans_set = _extract_unique_content_set(answer)
    ev_set = _extract_unique_content_set(evidence_text)
    if not ans_set or not ev_set:
        return {
            "key": "faithfulness",
            "label": "Faithfulness",
            "score": None,
            "status": "inconclusive",
            "explanation": "Insufficient terms to measure evidence grounding.",
            "method": "deterministic_rubric",
        }
    grounded = len(ans_set & ev_set)
    return {
        "key": "faithfulness",
        "label": "Faithfulness",
        "score": _clamp_score((grounded / len(ans_set)) * 100),
        "status": "scored",
        "explanation": f"{grounded} of {len(ans_set)} unique answer terms appear directly in the retrieved evidence passages.",
        "method": "deterministic_rubric",
    }


def _score_hallucination_risk(answer: str, source_text: str, source_label: str) -> dict[str, Any]:
    ans_set = _extract_unique_content_set(answer)
    src_set = _extract_unique_content_set(source_text)
    if not ans_set or not src_set:
        return {
            "key": "hallucinationRisk",
            "label": "Hallucination risk",
            "score": None,
            "status": "inconclusive",
            "explanation": f"Insufficient terms to estimate ungrounded content against {source_label}.",
            "method": "deterministic_rubric",
        }
    ungrounded = len(ans_set - src_set)
    term_risk = ungrounded / len(ans_set)
    ans_nums = _extract_numbers(answer)
    src_nums = _extract_numbers(source_text)
    num_risk = 0.0
    num_note = ""
    if ans_nums:
        missing_nums = len(ans_nums - src_nums)
        num_risk = missing_nums / len(ans_nums)
        num_note = f" Ungrounded numbers: {missing_nums}/{len(ans_nums)}."
    risk = term_risk * 0.65 + num_risk * 0.35 if ans_nums else term_risk
    return {
        "key": "hallucinationRisk",
        "label": "Hallucination risk",
        "score": _clamp_score(risk * 100),
        "status": "scored",
        "explanation": f"Heuristic lexical check vs {source_label}: {ungrounded}/{len(ans_set)} terms not found in source.{num_note}",
        "method": "deterministic_rubric",
    }


def _extract_claims(answer: str, evidence: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not evidence:
        return []
    raw_sentences = [
        _STRIP_PREFIX_RE.sub("", s).strip()
        for s in _SENTENCE_SPLIT_RE.split(re.sub(r"\n+", ". ", answer))
    ]
    raw_sentences = [s for s in raw_sentences if 25 <= len(s) <= 260]
    ranked = []
    for sentence in raw_sentences:
        terms = _extract_unique_content_set(sentence)
        if len(terms) < 3:
            continue
        has_num = 1 if re.search(r"\d", sentence) else 0
        ranked.append((has_num * 2 + min(len(terms), 8) / 8.0, sentence, terms))
    ranked.sort(key=lambda x: x[0], reverse=True)
    ranked = ranked[:5]

    prepared = [
        {
            "id": e["id"],
            "terms": _extract_unique_content_set(e["snippet"]),
            "nums": _extract_numbers(e["snippet"]),
        }
        for e in evidence
    ]

    claims: list[dict[str, Any]] = []
    for _, sentence, terms in ranked:
        claim_nums = _extract_numbers(sentence)
        best_overlap = 0.0
        matched_ids: list[str] = []
        for ev in prepared:
            overlap = len(terms & ev["terms"]) / len(terms)
            if overlap >= 0.35:
                matched_ids.append(ev["id"])
            if overlap > best_overlap:
                best_overlap = overlap
        nums_grounded = not claim_nums or all(
            any(n in ev["nums"] for ev in prepared) for n in claim_nums
        )
        if best_overlap >= 0.6 and nums_grounded:
            verdict = "supported"
            explanation = f"{round(best_overlap * 100)}% keyword overlap with cited evidence."
        elif best_overlap >= 0.35:
            verdict = "inconclusive"
            explanation = (
                f"Partial keyword overlap ({round(best_overlap * 100)}%); verify phrasing manually."
                if nums_grounded
                else f"Partial overlap ({round(best_overlap * 100)}%), but contains a number not found verbatim in evidence."
            )
        else:
            verdict = "unsupported"
            explanation = f"Low lexical overlap ({round(best_overlap * 100)}%) with retrieved passages."
        claims.append(
            {
                "claim": sentence,
                "verdict": verdict,
                "explanation": explanation,
                "sourceIds": matched_ids[:3],
            }
        )
    return claims


def _compute_weighted_overall(metrics: list[dict[str, Any]], weights: dict[str, float]) -> int | None:
    numerator = 0.0
    denominator = 0.0
    for m in metrics:
        if m["status"] != "scored" or m["score"] is None:
            continue
        key = m["key"]
        score = float(m["score"])
        if key == "relevance":
            w = float(weights.get("relevance", 0.25))
            numerator += score * w
            denominator += w
        elif key == "factualCorrectness":
            w = float(weights.get("factualCorrectness", 0.25))
            numerator += score * w
            denominator += w
        elif key == "faithfulness":
            w = float(weights.get("faithfulness", 0.2))
            numerator += score * w
            denominator += w
        elif key == "completeness":
            w = float(weights.get("completeness", 0.15))
            numerator += score * w
            denominator += w
        elif key == "hallucinationRisk":
            w = float(weights.get("hallucinationSafety", 0.15))
            numerator += (100.0 - score) * w
            denominator += w
    if denominator <= 0:
        return None
    return round(numerator / denominator)


def evaluate_response(
    *,
    prompt: str,
    answer: str,
    evidence: list[dict[str, Any]],
    enabled_metrics: list[str],
    weights: dict[str, float],
    reference_answer: str | None = None,
) -> dict[str, Any]:
    has_evidence = len(evidence) > 0
    has_ref = bool((reference_answer or "").strip())
    evidence_backed = has_evidence or has_ref
    evaluated_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

    evidence_text = "\n\n".join(e["snippet"] for e in evidence) if has_evidence else ""
    source_text = (reference_answer or "").strip() if has_ref else evidence_text
    source_label = "your reference answer" if has_ref else "retrieved evidence"

    limitations = [
        "Scores use deterministic, zero-cost rubric checks (no AI judge model is called and no extra API tokens are consumed).",
        "Rule-based lexical checks measure term coverage, structure, and source overlap — review final quality with human judgement for nuanced reasoning.",
    ]
    if not evidence_backed:
        limitations.append(
            "No reference answer or retrieved evidence was supplied; reference overlap, faithfulness, and hallucination risk are marked unavailable."
        )
    if "semanticSimilarity" in enabled_metrics and not has_ref:
        limitations.append(
            "Reference similarity requires a reference answer and was marked unavailable."
        )

    metrics: list[dict[str, Any]] = []
    for key in enabled_metrics:
        if key == "relevance":
            metrics.append(_score_relevance(prompt, answer))
        elif key == "completeness":
            metrics.append(_score_completeness(prompt, answer))
        elif key == "factualCorrectness":
            if not evidence_backed:
                metrics.append(
                    {
                        "key": key,
                        "label": "Reference overlap",
                        "score": None,
                        "status": "unavailable",
                        "explanation": "Provide a reference answer or retrieved evidence to measure overlap.",
                        "method": "unavailable",
                    }
                )
            else:
                metrics.append(_score_reference_overlap(answer, source_text, source_label))
        elif key == "faithfulness":
            if not has_evidence:
                metrics.append(
                    {
                        "key": key,
                        "label": "Faithfulness",
                        "score": None,
                        "status": "unavailable",
                        "explanation": "Requires retrieved document chunks or web evidence passages.",
                        "method": "unavailable",
                    }
                )
            else:
                metrics.append(_score_faithfulness(answer, evidence_text))
        elif key == "hallucinationRisk":
            if not evidence_backed:
                metrics.append(
                    {
                        "key": key,
                        "label": "Hallucination risk",
                        "score": None,
                        "status": "unavailable",
                        "explanation": "Provide a reference answer or retrieved evidence to detect ungrounded terms.",
                        "method": "unavailable",
                    }
                )
            else:
                metrics.append(_score_hallucination_risk(answer, source_text, source_label))
        elif key == "semanticSimilarity":
            if not has_ref:
                metrics.append(
                    {
                        "key": key,
                        "label": "Reference similarity",
                        "score": None,
                        "status": "unavailable",
                        "explanation": "Provide a reference answer to compute local cosine similarity.",
                        "method": "unavailable",
                    }
                )
            else:
                cos = _lexical_cosine_similarity(reference_answer or "", answer)
                if cos is None:
                    metrics.append(
                        {
                            "key": key,
                            "label": "Reference similarity",
                            "score": None,
                            "status": "inconclusive",
                            "explanation": "Not enough shared tokens to compute cosine similarity.",
                            "method": "lexical_cosine",
                        }
                    )
                else:
                    metrics.append(
                        {
                            "key": key,
                            "label": "Reference similarity",
                            "score": _clamp_score(cos * 100),
                            "status": "scored",
                            "explanation": f"Local unigram/bigram cosine similarity ({cos:.3f}) vs your reference answer (zero API cost).",
                            "method": "lexical_cosine",
                        }
                    )

    claims = _extract_claims(answer, evidence) if has_evidence else []
    overall = _compute_weighted_overall(metrics, weights)
    scored_count = sum(1 for m in metrics if m["status"] == "scored")
    truncated, _ = _detect_truncation(answer)

    summary_parts = [
        f"Scored with deterministic rules ({scored_count} metric{'s' if scored_count != 1 else ''} computed locally, no AI judge used)."
    ]
    if truncated:
        summary_parts.append("Output appears cut off before finishing — consider increasing Max tokens.")
    if not evidence_backed:
        summary_parts.append("Add a reference answer or use Document evaluation for grounding checks.")

    return {
        "overallScore": overall,
        "judgeModel": None,
        "evaluatedAt": evaluated_at,
        "evidenceBacked": evidence_backed,
        "limitations": limitations,
        "metrics": metrics,
        "claims": claims,
        "summary": " ".join(summary_parts),
    }
