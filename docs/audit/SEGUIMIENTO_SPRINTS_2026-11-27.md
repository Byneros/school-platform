# Seguimiento verificable de sprints — 2026-11-27

Este documento es una línea base de trabajo, no una declaración de aceptación. La rama publicada
`origin/master` estaba en `eefcad3`; la rama local `feature/dba-integration`, en `1541a7c`.
El checkout principal `master` estaba en `e038025`, cinco commits detrás del remoto, con cambios
sin confirmar. No se fusionaron ramas ni se modificaron datos de producción.

## Medición

El backlog no define estados ni criterios completos para las seis épicas de Sprint 1; tampoco se
obtuvo la definición de Sprint 2. Por tanto, avance y restante por sprint son **indeterminados**.
Propuesta pendiente de acuerdo: historias aceptadas / historias comprometidas, con denominador,
criterios y evidencia registrados. Un CI verde no equivale a aceptación funcional o de producción.

## Sprint 1 — calidad y hardening

Fuente: `docs/audit/SPRINT_BACKLOG.md` en `origin/master`. Las siguientes son tareas de cierre
propuestas a partir de las épicas, no historias ya aceptadas ni porcentajes oficiales.

| ID    | Prioridad | Actividad y dependencia                                                            | Criterio de aceptación                                                                |
| ----- | --------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| S1-01 | Alta      | Inventariar `any` del backend y reemplazar o justificar excepciones; acordar meta. | Meta documentada, inventario reproducible y typecheck correcto.                       |
| S1-02 | Alta      | Evaluar avisos de dependencias, rutas y aislamiento; priorizar según exposición.   | Avisos corregidos o riesgo aprobado y pruebas negativas entre instituciones exitosas. |
| S1-03 | Alta      | Probar importación Excel con archivos válidos, inválidos, duplicados y límites.    | Resultados reproducibles, aislamiento y ausencia de datos parciales indebidos.        |
| S1-04 | Media     | Medir y corregir avisos de React Hooks y verificar los flujos afectados.           | Lint según reglas acordadas y regresión funcional satisfactoria.                      |
| S1-05 | Media     | Definir y comprobar niveles, campos y privacidad del logger.                       | Registros útiles sin credenciales ni datos sensibles, verificados con casos de error. |
| S1-06 | Media     | Revisar el informe de React Doctor y acordar umbral y excepciones.                 | Informe del commit objetivo con hallazgos dentro del umbral aprobado.                 |

### Nueva evidencia de seguridad

`npm.cmd audit --omit=dev --json`, ejecutado el 2026-11-27 sobre el lockfile de
`feature/dba-integration`, devolvió 8 paquetes afectados: 1 crítico, 5 altos y 2 moderados.
Entre ellos: `proxy-addr` (crítico), `body-parser`, `nodemailer`, `react-router`,
`react-router-dom`, `zod`, `morgan` y `qs`. El resultado describe avisos de dependencias;
no demuestra explotación ni aplicabilidad concreta. Revisar versiones resueltas, condiciones de
exposición y actualizaciones compatibles; repetir audit y regresión después de cualquier cambio.
No extrapolar automáticamente este resultado al deployment de Render.

## Sprint 2 — alcance pendiente de recuperación

El checkout local antiguo lo menciona, pero no se encontró en `origin/master` una definición de
objetivos o tareas. GitHub Projects respondió que el recurso no es accesible para el token actual.

| ID    | Prioridad | Actividad                                                                            | Criterio de aceptación                                                                              |
| ----- | --------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| S2-01 | Alta      | Recuperar alcance y entregables desde el tablero o documentación original.           | Historias, criterios y estados trazables a su fuente.                                               |
| S2-02 | Alta      | Identificar versión esperada y comprobar despliegue, migraciones y flujos en Render. | Commit y resultados de aceptación del entorno real registrados. Depende de S2-01 y acceso a Render. |
| S2-03 | Media     | Establecer dependencias y calcular el avance con alcance recuperado.                 | Cálculo reproducible con denominador y evidencia. Depende de S2-01 y S2-02.                         |

## Registro y onboarding institucional — en progreso

### Verificación de Render, 2026-11-27

- `school-platform-api`: Render indica despliegue live `005977b618fb9b88f869874b599e80da6a800439`.
  `GET /health` respondió 200; `GET /ready` respondió 503 con `db`, `authSchema` y
  `schoolSchema` en `down` y `redis` en `up`. No se ha establecido la causa.
- `school-platform-web`: despliegue live `1ecae20772556b333fb2387eca6405be1d9f689c`;
  la URL del sitio respondió HTTP 200. Esto no verifica flujos autenticados.
- GitHub `master` devolvió `eefcad36875a57ea8172ec625766cc795f31123a`. Los dos SHA que
  Render declara desplegados devolvieron HTTP 422 al consultar sus commits en GitHub y no están
  disponibles en el checkout. La relación entre historiales y causa de la discrepancia se desconoce.
- El mensaje del deploy web menciona integración DBA. La conclusión anterior de que la rama DBA
  solo existía localmente no demuestra ausencia de ese trabajo en producción: falta comparar el
  contenido real de los artefactos desplegados y los historiales.
- La lista de PostgreSQL del workspace no mostró una base identificada como school-platform.
  Se desconoce dónde está alojada la base de la API y no se consultaron NIT ni migraciones.
- Ambos servicios indican despliegue automático por commit en `master`; la causa de la diferencia
  entre Render y GitHub no está determinada. No se ejecutó despliegue ni migración.

El [PR #2](https://github.com/Byneros/school-platform/pull/2) fue fusionado y el
[CI de master](https://github.com/Byneros/school-platform/actions/runs/42633823294) pasó migraciones,
pruebas tenant, build y smoke en CI. Esto no verifica datos ni deployment de producción.

| ID    | Prioridad | Actividad y dependencia                                                               | Criterio de aceptación                                                                                                                |
| ----- | --------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| ON-01 | Crítica   | Identificar commit desplegado y revisar duplicados de NIT antes de la migración.      | Duplicados resueltos si existen, migración aplicada y servicio disponible, con evidencia. Requiere acceso a Render y base autorizada. |
| ON-02 | Alta      | Probar registro y login reales con institución de prueba.                             | ADMIN asociado al colegio, respuesta segura y flujo completo observado. Depende de ON-01.                                             |
| ON-03 | Alta      | Ejecutar operaciones propias y cruzadas entre dos instituciones en rutas pertinentes. | Operaciones propias permitidas y cruzadas rechazadas, con resultados reproducibles. Depende de datos de prueba aislados.              |
| ON-04 | Alta      | Definir y probar reglas de documento por tipo.                                        | Reglas aprobadas y casos válidos e inválidos verificados en frontend y backend.                                                       |
| ON-05 | Media     | Confirmar política de login, SMTP y 2FA si corresponden al alcance.                   | Configuración y resultados del flujo acordado verificados sin registrar secretos.                                                     |
| ON-06 | Media     | Actualizar el backlog con evidencia y aceptación.                                     | Cada criterio enlaza a resultado y commit o entorno correspondiente. Depende de ON-01 a ON-05.                                        |

## Rama local DBA — sin sprint asignado

`feature/dba-integration` está 10 commits por delante de `origin/master` y agrega tres migraciones,
currículo, gobernanza DBA, interfaz y pruebas. Antes de integrarla, revisar cambios y migraciones,
ejecutar pruebas de integración con base aislada, comprobar aislamiento y validar la interfaz.
No se verificó aceptación funcional ni CI de esta rama. El catálogo oficial requiere fuentes y
verificación humana conforme a `docs/curriculum/DBA_IMPORT.md` de dicha rama.

Resultados locales del 2026-11-27 en `1541a7c`:

- `git diff --check origin/master...HEAD`: correcto.
- `npm.cmd run lint`: correcto.
- `npm.cmd run typecheck`: correcto para API y web.
- `npx.cmd tsx --test apps/api/tests/curriculum-schema.test.ts`: 2/2 pruebas correctas.
- Docker Desktop no respondió; no se ejecutaron migraciones ni pruebas con PostgreSQL y Redis.

## Próximos pasos

1. Recuperar acceso al tablero y definición del Sprint 2.
2. Revisar los avisos de seguridad y reproducir el diagnóstico sobre el commit que se desplegará.
3. Habilitar infraestructura de pruebas aislada y completar regresión de DBA y aislamiento.
4. Verificar en Render el commit y los datos antes de planificar migraciones y QA funcional.
5. Registrar evidencia de aceptación y calcular avances solo con el alcance acordado.
