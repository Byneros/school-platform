import { useEffect, useMemo, useState } from "react";

import Section from "../components/Section";
import { apiDelete, apiGet, apiPatch, apiPost } from "../services/api";
import { gradeLabel } from "../services/grades";

type TeachingAssignment = { gradeLevel: string; group: string };
type CurriculumSource = {
  area: string;
  title: string;
  authority: string;
  sourceUrl: string;
  edition: string;
  attribution: string;
  verifiedAt: string;
  rightsNote: string | null;
  termsUrl: string | null;
};
type LearningRight = {
  id: string;
  area: string;
  subject: string | null;
  code: string;
  gradeLevel: string;
  statement: string;
  competencies: string | null;
  evidence: string | null;
  sourceLocator: string | null;
  sourceId: string | null;
  basedOnId: string | null;
  contentOrigin: string;
  status: "DRAFT" | "PENDING_REVIEW" | "APPROVED" | "CHANGES_REQUESTED" | "ARCHIVED";
  reviewComment: string | null;
  isOwner?: boolean;
  canReview?: boolean;
  createdById: string | null;
  createdBy: { id: string; fullName: string } | null;
  reviewedBy: { id: string; fullName: string } | null;
  source: CurriculumSource | null;
};
type LearningRightVersion = {
  id: string;
  version: number;
  snapshot: Record<string, unknown>;
  changeReason: string | null;
  createdAt: string;
  changedBy: { id: string; fullName: string } | null;
};
type Plan = {
  id: string;
  gradeLevel: string;
  group: string | null;
  subject: string;
  title: string;
  objectives: string;
  activities: string;
  resources: string | null;
  evaluationCriteria: string | null;
  status: "DRAFT" | "READY";
  updatedAt: string;
  learningRights: Array<{ learningRight: LearningRight }>;
};
type Progress = {
  learningRight: LearningRight;
  linkedTasks: Array<{ id: string; title: string; group: string | null }>;
  linkedTaskCount: number;
  studentsWithRecordedScores: number;
};

const PERIODS = ["P1", "P2", "P3", "P4"];
const AREAS = [
  "CIENCIAS_NATURALES",
  "CIENCIAS_SOCIALES",
  "LENGUAJE",
  "MATEMATICAS",
  "INGLES",
  "TRANSICION",
];
const AREA_LABELS: Record<string, string> = {
  CIENCIAS_NATURALES: "Ciencias Naturales",
  CIENCIAS_SOCIALES: "Ciencias Sociales",
  LENGUAJE: "Lenguaje",
  MATEMATICAS: "Matematicas",
  INGLES: "Ingles",
  TRANSICION: "Transicion",
};
const STATUS_LABELS: Record<LearningRight["status"], string> = {
  DRAFT: "Borrador",
  PENDING_REVIEW: "Pendiente de revision",
  APPROVED: "Aprobado",
  CHANGES_REQUESTED: "Cambios solicitados",
  ARCHIVED: "Archivado",
};

function gradeSortKey(grade: string) {
  const order = [
    "PRE_JARDIN",
    "JARDIN",
    "TRANSICION",
    "PRIMERO",
    "SEGUNDO",
    "TERCERO",
    "CUARTO",
    "QUINTO",
    "SEXTO",
    "SEPTIMO",
    "OCTAVO",
    "NOVENO",
    "DECIMO",
    "ONCE",
  ];
  return order.indexOf(grade);
}

function sourceLabel(source: CurriculumSource) {
  return `${source.title} · ${source.authority} · ${source.edition}`;
}

export default function TeacherCurriculum() {
  const [assignments, setAssignments] = useState<TeachingAssignment[]>([]);
  const [gradeLevel, setGradeLevel] = useState("");
  const [group, setGroup] = useState("");
  const [period, setPeriod] = useState("P1");
  const [area, setArea] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [rights, setRights] = useState<LearningRight[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [progress, setProgress] = useState<Progress[]>([]);
  const [selectedRightIds, setSelectedRightIds] = useState<string[]>([]);
  const [form, setForm] = useState({
    subject: "",
    title: "",
    objectives: "",
    activities: "",
    resources: "",
    evaluationCriteria: "",
  });
  const [loading, setLoading] = useState(true);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [rightForm, setRightForm] = useState({
    area: "",
    subject: "",
    code: "",
    statement: "",
    competencies: "",
    evidence: "",
    basedOnId: "",
  });
  const [editingRightId, setEditingRightId] = useState("");
  const [rightSaving, setRightSaving] = useState(false);
  const [reviewComments, setReviewComments] = useState<Record<string, string>>({});
  const [history, setHistory] = useState<Record<string, LearningRightVersion[]>>({});
  const [historyLoading, setHistoryLoading] = useState("");

  const grades = useMemo(
    () =>
      Array.from(new Set(assignments.map((assignment) => assignment.gradeLevel))).sort(
        (a, b) => gradeSortKey(a) - gradeSortKey(b)
      ),
    [assignments]
  );
  const groups = useMemo(
    () =>
      Array.from(
        new Set(
          assignments
            .filter((assignment) => assignment.gradeLevel === gradeLevel)
            .map((assignment) => assignment.group || "")
        )
      ).sort((a, b) => a.localeCompare(b, "es", { numeric: true })),
    [assignments, gradeLevel]
  );

  const loadPlans = async () => {
    const response = await apiGet<Plan[]>("/teacher/curriculum/plans");
    setPlans(Array.isArray(response) ? response : []);
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      apiGet<TeachingAssignment[]>("/teacher/curriculum/assignments"),
      apiGet<Plan[]>("/teacher/curriculum/plans"),
    ])
      .then(([assignmentResponse, planResponse]) => {
        if (!active) return;
        const nextAssignments = Array.isArray(assignmentResponse) ? assignmentResponse : [];
        setAssignments(nextAssignments);
        setPlans(Array.isArray(planResponse) ? planResponse : []);
        if (nextAssignments.length) {
          const nextGrade = [...new Set(nextAssignments.map((item) => item.gradeLevel))].sort(
            (a, b) => gradeSortKey(a) - gradeSortKey(b)
          )[0];
          setGradeLevel(nextGrade || "");
        }
      })
      .catch((requestError: unknown) => {
        if (active)
          setError(
            requestError instanceof Error
              ? requestError.message
              : "No se pudo cargar la planeacion."
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!groups.includes(group)) setGroup(groups[0] || "");
  }, [groups, group]);

  useEffect(() => {
    if (!gradeLevel) {
      setRights([]);
      setProgress([]);
      return;
    }
    let active = true;
    setError("");
    setCatalogLoading(true);
    const query = new URLSearchParams({ gradeLevel, period });
    if (area) query.set("area", area);
    if (search) query.set("search", search);
    if (group) query.set("group", group);
    Promise.all([
      apiGet<LearningRight[]>(`/teacher/curriculum/rights?${query.toString()}`),
      apiGet<Progress[]>(`/teacher/curriculum/progress?${query.toString()}`),
    ])
      .then(([rightResponse, progressResponse]) => {
        if (!active) return;
        setRights(Array.isArray(rightResponse) ? rightResponse : []);
        setProgress(Array.isArray(progressResponse) ? progressResponse : []);
      })
      .catch((requestError: unknown) => {
        if (active)
          setError(
            requestError instanceof Error
              ? requestError.message
              : "No se pudo cargar el catalogo DBA."
          );
      })
      .finally(() => {
        if (active) setCatalogLoading(false);
      });
    return () => {
      active = false;
    };
  }, [gradeLevel, group, period, area, search]);

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    setSearch(searchInput.trim());
  };

  const toggleRight = (rightId: string) => {
    setSelectedRightIds((current) =>
      current.includes(rightId) ? current.filter((id) => id !== rightId) : [...current, rightId]
    );
  };

  const createPlan = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setMessage("");
    if (!gradeLevel || !form.subject.trim() || !form.title.trim()) {
      setError("Selecciona un grado e ingresa la asignatura y el nombre de la planeacion.");
      return;
    }
    setSaving(true);
    try {
      await apiPost("/teacher/curriculum/plans", {
        gradeLevel,
        group: group || undefined,
        subject: form.subject.trim(),
        title: form.title.trim(),
        objectives: form.objectives.trim(),
        activities: form.activities.trim(),
        resources: form.resources.trim() || undefined,
        evaluationCriteria: form.evaluationCriteria.trim() || undefined,
        learningRightIds: selectedRightIds,
      });
      setForm({
        subject: "",
        title: "",
        objectives: "",
        activities: "",
        resources: "",
        evaluationCriteria: "",
      });
      setSelectedRightIds([]);
      await loadPlans();
      setMessage("Planeacion guardada. Las asociaciones DBA no modifican calificaciones.");
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error ? requestError.message : "No se pudo guardar la planeacion."
      );
    } finally {
      setSaving(false);
    }
  };

  const togglePlanStatus = async (plan: Plan) => {
    setError("");
    setMessage("");
    try {
      await apiPatch(`/teacher/curriculum/plans/${plan.id}`, {
        status: plan.status === "DRAFT" ? "READY" : "DRAFT",
      });
      await loadPlans();
      setMessage("Estado de la planeacion actualizado.");
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "No se pudo actualizar la planeacion."
      );
    }
  };

  const removePlan = async (plan: Plan) => {
    if (!window.confirm(`Eliminar la planeacion "${plan.title}"?`)) return;
    setError("");
    setMessage("");
    try {
      await apiDelete(`/teacher/curriculum/plans/${plan.id}`);
      await loadPlans();
      setMessage("Planeacion eliminada.");
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error ? requestError.message : "No se pudo eliminar la planeacion."
      );
    }
  };

  const resetRightForm = () => {
    setEditingRightId("");
    setRightForm({
      area: "",
      subject: "",
      code: "",
      statement: "",
      competencies: "",
      evidence: "",
      basedOnId: "",
    });
  };

  const saveRight = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setMessage("");
    setRightSaving(true);
    const payload = {
      area: rightForm.area.trim(),
      subject: rightForm.subject.trim(),
      code: rightForm.code.trim(),
      gradeLevel,
      statement: rightForm.statement.trim(),
      competencies: rightForm.competencies.trim() || undefined,
      evidence: rightForm.evidence.trim() || undefined,
      basedOnId: rightForm.basedOnId || undefined,
    };
    try {
      if (editingRightId) {
        await apiPatch(`/teacher/curriculum/rights/${editingRightId}`, payload);
        setHistory((current) => {
          const next = { ...current };
          delete next[editingRightId];
          return next;
        });
        setMessage("Borrador DBA actualizado.");
      } else {
        await apiPost("/teacher/curriculum/rights", payload);
        setMessage("Borrador DBA creado.");
      }
      resetRightForm();
      await reloadRights();
    } catch (requestError: unknown) {
      setError(requestError instanceof Error ? requestError.message : "No se pudo guardar el DBA.");
    } finally {
      setRightSaving(false);
    }
  };

  const reloadRights = async () => {
    if (!gradeLevel) return;
    const query = new URLSearchParams({ gradeLevel });
    if (area) query.set("area", area);
    if (search) query.set("search", search);
    const response = await apiGet<LearningRight[]>(
      `/teacher/curriculum/rights?${query.toString()}`
    );
    setRights(Array.isArray(response) ? response : []);
  };

  const editRight = (right: LearningRight) => {
    setEditingRightId(right.id);
    setRightForm({
      area: right.area,
      subject: right.subject || "",
      code: right.code,
      statement: right.statement,
      competencies: right.competencies || "",
      evidence: right.evidence || "",
      basedOnId: right.basedOnId || "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const submitRight = async (right: LearningRight) => {
    setError("");
    setMessage("");
    try {
      await apiPost(`/teacher/curriculum/rights/${right.id}/submit`, {});
      await reloadRights();
      setMessage("DBA enviado a revision.");
    } catch (requestError: unknown) {
      setError(requestError instanceof Error ? requestError.message : "No se pudo enviar el DBA.");
    }
  };

  const reviewRight = async (right: LearningRight, decision: "APPROVE" | "RETURN" | "ARCHIVE") => {
    const comment = reviewComments[right.id]?.trim() || "";
    if (decision === "RETURN" && !comment) {
      setError("Escribe las correcciones solicitadas antes de devolver el DBA.");
      return;
    }
    if (decision === "ARCHIVE" && !window.confirm(`Archivar el DBA ${right.code}?`)) return;
    setError("");
    setMessage("");
    try {
      await apiPost(`/teacher/curriculum/rights/${right.id}/review`, {
        decision,
        ...(comment ? { comment } : {}),
      });
      setReviewComments((current) => ({ ...current, [right.id]: "" }));
      await reloadRights();
      setMessage(
        decision === "APPROVE"
          ? "DBA aprobado."
          : decision === "RETURN"
            ? "DBA devuelto con comentarios."
            : "DBA archivado."
      );
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error ? requestError.message : "No se pudo actualizar la revision."
      );
    }
  };

  const toggleHistory = async (right: LearningRight) => {
    if (history[right.id]) {
      setHistory((current) => {
        const next = { ...current };
        delete next[right.id];
        return next;
      });
      return;
    }
    setHistoryLoading(right.id);
    try {
      const response = await apiGet<LearningRightVersion[]>(
        `/teacher/curriculum/rights/${right.id}/versions`
      );
      setHistory((current) => ({
        ...current,
        [right.id]: Array.isArray(response) ? response : [],
      }));
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error ? requestError.message : "No se pudo cargar el historial."
      );
    } finally {
      setHistoryLoading("");
    }
  };

  const progressByRight = useMemo(
    () => new Map(progress.map((item) => [item.learningRight.id, item])),
    [progress]
  );

  if (loading) return <div className="card">Cargando planeacion curricular...</div>;

  return (
    <div className="grid" style={{ gap: 20 }}>
      <Section title="Planeacion curricular y DBA">
        <div className="help-card">
          Consulta referencias curriculares oficiales y DBA institucionales autorizados para tu
          perfil. Puedes vincularlos con planeaciones y tareas; el sistema no genera texto
          curricular ni determina dominio o notas.
        </div>
        {error && (
          <div className="card" role="alert" style={{ borderColor: "#fca5a5", color: "#991b1b" }}>
            {error}
          </div>
        )}
        {message && (
          <div className="card" role="status" style={{ borderColor: "#86efac", color: "#166534" }}>
            {message}
          </div>
        )}
        <div className="card grid grid-3">
          <label>
            Grado
            <select
              className="input"
              value={gradeLevel}
              onChange={(event) => setGradeLevel(event.target.value)}
            >
              <option value="">Selecciona un grado</option>
              {grades.map((grade) => (
                <option key={grade} value={grade}>
                  {gradeLabel(grade)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Grupo
            <select
              className="input"
              value={group}
              onChange={(event) => setGroup(event.target.value)}
            >
              {groups.map((value) => (
                <option key={value || "todos"} value={value}>
                  {value ? `Grupo ${value}` : "Todos los grupos / sin grupo"}
                </option>
              ))}
            </select>
          </label>
          <label>
            Periodo de seguimiento
            <select
              className="input"
              value={period}
              onChange={(event) => setPeriod(event.target.value)}
            >
              {PERIODS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
        </div>
        {grades.length === 0 && (
          <div className="card" role="status">
            No hay grados o grupos asignados al perfil docente. Solicita al administrador actualizar
            la asignacion academica.
          </div>
        )}
      </Section>

      <Section title="Catalogo DBA">
        <div className="help-card">
          El repositorio no contiene textos DBA precargados. Consulta la{" "}
          <a
            href="https://www.colombiaaprende.edu.co/contenidos/coleccion/derechos-basicos-de-aprendizaje"
            target="_blank"
            rel="noreferrer"
          >
            coleccion oficial Colombia Aprende
          </a>
          . Las fuentes se importan por separado despues de verificar los documentos y sus
          condiciones de uso.
        </div>
        <form className="card grid grid-3" onSubmit={submitSearch}>
          <label>
            Area
            <select
              className="input"
              value={area}
              onChange={(event) => setArea(event.target.value)}
            >
              <option value="">Todas las areas</option>
              {AREAS.map((value) => (
                <option key={value} value={value}>
                  {AREA_LABELS[value]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Buscar codigo o texto
            <input
              className="input"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
          </label>
          <button className="button" type="submit" disabled={!gradeLevel || catalogLoading}>
            {catalogLoading ? "Cargando..." : "Buscar DBA"}
          </button>
        </form>
        {rights.length === 0 && !catalogLoading ? (
          <div className="card" role="status">
            No hay DBA disponibles para este filtro. Las referencias oficiales solo se muestran
            cuando han sido importadas con trazabilidad verificada.
          </div>
        ) : (
          <div className="grid" style={{ gap: 10 }}>
            {rights.map((right) => (
              <article className="card" key={right.id} style={{ display: "grid", gap: 8 }}>
                <strong>
                  {right.code} · {AREA_LABELS[right.area] || right.area} ·{" "}
                  {gradeLabel(right.gradeLevel)}
                </strong>
                <div>{right.statement}</div>
                {right.source ? (
                  <>
                    <small style={{ color: "#64748b" }}>
                      {sourceLabel(right.source)}
                      {right.sourceLocator ? ` · ${right.sourceLocator}` : ""}
                    </small>
                    {right.source.rightsNote && (
                      <small style={{ color: "#64748b" }}>{right.source.rightsNote}</small>
                    )}
                    <a href={right.source.sourceUrl} target="_blank" rel="noreferrer">
                      Ver fuente oficial
                    </a>
                    {right.source.termsUrl && (
                      <a href={right.source.termsUrl} target="_blank" rel="noreferrer">
                        Consultar condiciones de uso
                      </a>
                    )}
                  </>
                ) : (
                  <small style={{ color: "#64748b" }}>
                    DBA institucional · {STATUS_LABELS[right.status]}
                    {right.createdBy?.fullName ? ` · Creado por ${right.createdBy.fullName}` : ""}
                  </small>
                )}
                {right.reviewComment && (
                  <div className="help-card">Comentario de revision: {right.reviewComment}</div>
                )}
                <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <input
                    type="checkbox"
                    checked={selectedRightIds.includes(right.id)}
                    disabled={
                      right.status !== "APPROVED" &&
                      right.status !== "DRAFT" &&
                      right.status !== "CHANGES_REQUESTED"
                    }
                    onChange={() => toggleRight(right.id)}
                  />
                  Asociar a la nueva planeacion
                </label>
                {right.isOwner &&
                  (right.status === "DRAFT" || right.status === "CHANGES_REQUESTED") && (
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button
                        className="button secondary"
                        type="button"
                        onClick={() => editRight(right)}
                      >
                        Editar borrador
                      </button>
                      <button className="button" type="button" onClick={() => submitRight(right)}>
                        Enviar a revision
                      </button>
                    </div>
                  )}
                {right.canReview && right.status === "PENDING_REVIEW" && (
                  <div className="grid" style={{ gap: 8 }}>
                    <label>
                      Comentarios para el autor
                      <textarea
                        className="input"
                        rows={2}
                        maxLength={2000}
                        value={reviewComments[right.id] || ""}
                        onChange={(event) =>
                          setReviewComments((current) => ({
                            ...current,
                            [right.id]: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button
                        className="button"
                        type="button"
                        onClick={() => reviewRight(right, "APPROVE")}
                      >
                        Aprobar
                      </button>
                      <button
                        className="button secondary"
                        type="button"
                        onClick={() => reviewRight(right, "RETURN")}
                      >
                        Devolver con cambios
                      </button>
                    </div>
                  </div>
                )}
                {right.canReview && right.status === "APPROVED" && (
                  <button
                    className="button danger"
                    type="button"
                    onClick={() => reviewRight(right, "ARCHIVE")}
                  >
                    Archivar DBA
                  </button>
                )}
                {right.sourceId && (
                  <small style={{ color: "#64748b" }}>
                    Referencia oficial: {right.basedOnId || "Original"}
                  </small>
                )}
                {right.status !== "ARCHIVED" && (
                  <button
                    className="button secondary"
                    type="button"
                    disabled={historyLoading === right.id}
                    onClick={() => toggleHistory(right)}
                  >
                    {historyLoading === right.id
                      ? "Cargando historial..."
                      : history[right.id]
                        ? "Ocultar historial"
                        : "Ver historial"}
                  </button>
                )}
                {history[right.id] && (
                  <div className="help-card">
                    <strong>Historial de versiones</strong>
                    {history[right.id].length === 0 ? (
                      <div>No hay versiones registradas para este DBA.</div>
                    ) : (
                      history[right.id].map((version) => (
                        <div
                          key={version.id}
                          style={{ borderTop: "1px solid #cbd5e1", marginTop: 8, paddingTop: 8 }}
                        >
                          <strong>Version {version.version}</strong>
                          {" · "}
                          {new Date(version.createdAt).toLocaleString("es-CO")}
                          {version.changedBy?.fullName ? ` · ${version.changedBy.fullName}` : ""}
                          {version.changeReason ? ` · ${version.changeReason}` : ""}
                          <div>
                            {String(version.snapshot.statement || "Contenido no disponible")}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </Section>

      <Section title={editingRightId ? "Editar DBA institucional" : "Crear DBA institucional"}>
        <form className="card grid" style={{ gap: 12 }} onSubmit={saveRight}>
          <div className="help-card">
            Los DBA personalizados comienzan como borradores y no son visibles para otros docentes
            hasta que un revisor institucional los apruebe. La referencia oficial es opcional y
            requiere una cita manual fiel.
          </div>
          <div className="grid grid-2">
            <label>
              Area
              <select
                className="input"
                required
                value={rightForm.area}
                onChange={(event) =>
                  setRightForm((current) => ({ ...current, area: event.target.value }))
                }
              >
                <option value="">Selecciona un area</option>
                {AREAS.map((value) => (
                  <option key={value} value={value}>
                    {AREA_LABELS[value]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Asignatura
              <input
                className="input"
                required
                maxLength={100}
                value={rightForm.subject}
                onChange={(event) =>
                  setRightForm((current) => ({ ...current, subject: event.target.value }))
                }
              />
            </label>
            <label>
              Codigo institucional
              <input
                className="input"
                required
                maxLength={80}
                value={rightForm.code}
                onChange={(event) =>
                  setRightForm((current) => ({ ...current, code: event.target.value }))
                }
              />
            </label>
            <label>
              Grado
              <input className="input" readOnly value={gradeLevel ? gradeLabel(gradeLevel) : ""} />
            </label>
          </div>
          <label>
            Enunciado
            <textarea
              className="input"
              required
              rows={3}
              maxLength={10000}
              value={rightForm.statement}
              onChange={(event) =>
                setRightForm((current) => ({ ...current, statement: event.target.value }))
              }
            />
          </label>
          <div className="grid grid-2">
            <label>
              Competencias (opcional)
              <textarea
                className="input"
                rows={3}
                maxLength={10000}
                value={rightForm.competencies}
                onChange={(event) =>
                  setRightForm((current) => ({ ...current, competencies: event.target.value }))
                }
              />
            </label>
            <label>
              Evidencias (opcional)
              <textarea
                className="input"
                rows={3}
                maxLength={10000}
                value={rightForm.evidence}
                onChange={(event) =>
                  setRightForm((current) => ({ ...current, evidence: event.target.value }))
                }
              />
            </label>
          </div>
          {!editingRightId && (
            <label>
              Adaptar desde referencia oficial (opcional)
              <select
                className="input"
                value={rightForm.basedOnId}
                onChange={(event) =>
                  setRightForm((current) => ({ ...current, basedOnId: event.target.value }))
                }
              >
                <option value="">Sin referencia oficial</option>
                {rights
                  .filter((right) => right.sourceId && right.gradeLevel === gradeLevel)
                  .map((right) => (
                    <option key={right.id} value={right.id}>
                      {right.code} · {right.subject || right.area}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="button" disabled={rightSaving || !gradeLevel}>
              {rightSaving ? "Guardando..." : editingRightId ? "Guardar cambios" : "Crear borrador"}
            </button>
            {editingRightId && (
              <button className="button secondary" type="button" onClick={resetRightForm}>
                Cancelar edicion
              </button>
            )}
          </div>
        </form>
      </Section>

      <Section title="Nueva planeacion de clase">
        <form className="card grid" style={{ gap: 12 }} onSubmit={createPlan}>
          <div className="grid grid-2">
            <label>
              Asignatura
              <input
                className="input"
                maxLength={100}
                required
                value={form.subject}
                onChange={(event) =>
                  setForm((current) => ({ ...current, subject: event.target.value }))
                }
              />
            </label>
            <label>
              Nombre de la planeacion
              <input
                className="input"
                maxLength={180}
                required
                value={form.title}
                onChange={(event) =>
                  setForm((current) => ({ ...current, title: event.target.value }))
                }
              />
            </label>
          </div>
          <label>
            Objetivos
            <textarea
              className="input"
              rows={3}
              required
              value={form.objectives}
              onChange={(event) =>
                setForm((current) => ({ ...current, objectives: event.target.value }))
              }
            />
          </label>
          <label>
            Actividades
            <textarea
              className="input"
              rows={4}
              required
              value={form.activities}
              onChange={(event) =>
                setForm((current) => ({ ...current, activities: event.target.value }))
              }
            />
          </label>
          <div className="grid grid-2">
            <label>
              Recursos
              <textarea
                className="input"
                rows={3}
                value={form.resources}
                onChange={(event) =>
                  setForm((current) => ({ ...current, resources: event.target.value }))
                }
              />
            </label>
            <label>
              Criterios de evaluacion
              <textarea
                className="input"
                rows={3}
                value={form.evaluationCriteria}
                onChange={(event) =>
                  setForm((current) => ({ ...current, evaluationCriteria: event.target.value }))
                }
              />
            </label>
          </div>
          <div className="help-card">
            DBA seleccionados: {selectedRightIds.length}. La asociacion no modifica calificaciones
            ni infiere si un estudiante domina un aprendizaje.
          </div>
          <button className="button" disabled={saving || !gradeLevel}>
            {saving ? "Guardando..." : "Guardar planeacion"}
          </button>
        </form>
      </Section>

      <Section title="Planeaciones guardadas">
        {plans.length === 0 ? (
          <div className="card">Aun no tienes planeaciones guardadas.</div>
        ) : (
          <div className="grid" style={{ gap: 10 }}>
            {plans.map((plan) => (
              <article className="card" key={plan.id} style={{ display: "grid", gap: 8 }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <strong>{plan.title}</strong>
                  <span>{plan.status === "READY" ? "Lista" : "Borrador"}</span>
                </div>
                <div>
                  {plan.subject} · {gradeLabel(plan.gradeLevel)}
                  {plan.group ? ` · Grupo ${plan.group}` : ""}
                </div>
                <div>{plan.learningRights.length} DBA asociados</div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    className="button secondary"
                    type="button"
                    onClick={() => togglePlanStatus(plan)}
                  >
                    {plan.status === "DRAFT" ? "Marcar lista" : "Volver a borrador"}
                  </button>
                  <button className="button danger" type="button" onClick={() => removePlan(plan)}>
                    Eliminar
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </Section>

      <Section title="Seguimiento de actividades DBA">
        <div className="help-card">
          Este seguimiento muestra si hay tareas vinculadas y si se han registrado calificaciones,
          no mide dominio ni clasifica estudiantes.
        </div>
        {rights.map((right) => {
          const item = progressByRight.get(right.id);
          return (
            <div className="card" key={`progress-${right.id}`} style={{ marginBottom: 8 }}>
              <strong>{right.code}</strong> · {AREA_LABELS[right.area] || right.area}
              <div>
                {item?.linkedTaskCount
                  ? `${item.linkedTaskCount} tarea(s) vinculada(s) · ${item.studentsWithRecordedScores} estudiante(s) con calificaciones registradas`
                  : "Sin tareas vinculadas en este periodo"}
              </div>
              {item?.linkedTasks.map((task) => (
                <small key={task.id} style={{ color: "#64748b" }}>
                  {task.title}
                  {task.group ? ` · Grupo ${task.group}` : ""}
                </small>
              ))}
            </div>
          );
        })}
      </Section>
    </div>
  );
}
