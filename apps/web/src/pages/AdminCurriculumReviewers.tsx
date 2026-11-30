import { useEffect, useMemo, useState } from "react";

import Section from "../components/Section";
import { apiDelete, apiGet, apiPost } from "../services/api";

type TeacherUser = {
  id: string;
  fullName: string;
  email: string;
  role: string;
  isActive: boolean;
};

type ReviewerGrant = {
  schoolId: string;
  userId: string;
  createdAt: string;
  user: TeacherUser;
};

type UserListResponse = { data: TeacherUser[]; total: number };

type CatalogSummary = { officialRights: number; sources: number };

export default function AdminCurriculumReviewers() {
  const [teachers, setTeachers] = useState<TeacherUser[]>([]);
  const [reviewers, setReviewers] = useState<ReviewerGrant[]>([]);
  const [catalog, setCatalog] = useState<CatalogSummary | null>(null);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyUserId, setBusyUserId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const availableTeachers = useMemo(
    () =>
      teachers.filter(
        (teacher) => teacher.isActive && !reviewers.some((grant) => grant.userId === teacher.id)
      ),
    [teachers, reviewers]
  );

  const load = async () => {
    setError("");
    try {
      const [userResponse, reviewerResponse, catalogResponse] = await Promise.all([
        apiGet<UserListResponse>("/users?page=1&pageSize=500&role=TEACHER"),
        apiGet<ReviewerGrant[]>("/admin/curriculum/reviewers"),
        apiGet<CatalogSummary>("/admin/curriculum/summary").catch(() => null),
      ]);
      setTeachers(userResponse?.data || []);
      setReviewers(Array.isArray(reviewerResponse) ? reviewerResponse : []);
      setCatalog(catalogResponse ?? null);
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "No se pudo cargar la administracion de revisores."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const assignReviewer = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedUserId) return;
    setError("");
    setMessage("");
    setSaving(true);
    try {
      await apiPost("/admin/curriculum/reviewers", { userId: selectedUserId });
      setSelectedUserId("");
      await load();
      setMessage("Permiso de revision curricular asignado.");
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "No se pudo asignar el permiso de revision."
      );
    } finally {
      setSaving(false);
    }
  };

  const revokeReviewer = async (grant: ReviewerGrant) => {
    if (!window.confirm(`Retirar el permiso de revision de ${grant.user.fullName}?`)) return;
    setError("");
    setMessage("");
    setBusyUserId(grant.userId);
    try {
      await apiDelete(`/admin/curriculum/reviewers/${grant.userId}`);
      await load();
      setMessage("Permiso de revision retirado.");
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "No se pudo retirar el permiso de revision."
      );
    } finally {
      setBusyUserId("");
    }
  };

  if (loading) return <div className="card">Cargando revisores curriculares...</div>;

  return (
    <div className="grid" style={{ gap: 20 }}>
      <Section title="Catálogo DBA">
        <div className="card">
          {catalog ? (
            <>
              <strong style={{ fontSize: 28 }}>{catalog.officialRights}</strong>
              <div>
                derechos oficiales aprobados, importados desde {catalog.sources} fuentes del MEN.
              </div>
            </>
          ) : (
            "No se pudo cargar el conteo del catálogo DBA."
          )}
        </div>
      </Section>

      <Section title="Revisores curriculares">
        <div className="help-card">
          Asigna docentes activos de esta institucion para revisar DBA personalizados. Los permisos
          aplican solo al colegio actual; el autor de un DBA no puede aprobarlo.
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
        <form className="card grid grid-2" onSubmit={assignReviewer}>
          <label>
            Docente
            <select
              className="input"
              value={selectedUserId}
              required
              onChange={(event) => setSelectedUserId(event.target.value)}
            >
              <option value="">Selecciona un docente activo</option>
              {availableTeachers.map((teacher) => (
                <option key={teacher.id} value={teacher.id}>
                  {teacher.fullName} · {teacher.email}
                </option>
              ))}
            </select>
          </label>
          <button className="button" disabled={saving || availableTeachers.length === 0}>
            {saving ? "Asignando..." : "Asignar como revisor"}
          </button>
          {availableTeachers.length === 0 && (
            <div className="help-card">No hay otros docentes activos disponibles para asignar.</div>
          )}
        </form>
      </Section>

      <Section title="Docentes con permiso de revision">
        {reviewers.length === 0 ? (
          <div className="card">Aun no se han asignado revisores curriculares.</div>
        ) : (
          <div className="grid" style={{ gap: 10 }}>
            {reviewers.map((grant) => (
              <article
                className="card"
                key={grant.userId}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <strong>{grant.user.fullName}</strong>
                  <div>{grant.user.email}</div>
                  <small style={{ color: "#64748b" }}>
                    Asignado el {new Date(grant.createdAt).toLocaleDateString("es-CO")}
                  </small>
                </div>
                <button
                  className="button danger"
                  type="button"
                  disabled={busyUserId === grant.userId}
                  onClick={() => revokeReviewer(grant)}
                >
                  {busyUserId === grant.userId ? "Retirando..." : "Retirar permiso"}
                </button>
              </article>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}
