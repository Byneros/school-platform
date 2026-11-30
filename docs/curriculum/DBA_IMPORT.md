# Importacion del catalogo DBA

## Estado del contenido

El 2026-11-27 se importaron 345 DBA transcritos de los PDF oficiales del MEN para Matematicas (119), Lenguaje (88), Ciencias Sociales (81), Ciencias Naturales (54) y Transicion (3). El 2026-11-29 se agregaron los 25 DBA de Ingles (transicion a 5.o), para un total de 370. El archivo fuente es `docs/curriculum/dba-oficial-2016.json` y cada registro conserva el SHA-256 del PDF, la edicion y la pagina de origen. No se incluyen ejemplos de DBA ni texto curricular inventado en el codigo.

La cartilla de Ingles usa distintivos numerados como recurso grafico que no coinciden con los bloques de enunciados; por eso la transcripcion se organizo por grado y pagina, no por el numero del distintivo. Queda pendiente la revision humana de la transcripcion y de las condiciones de uso descritas mas abajo.

Colombia Aprende presenta la coleccion oficial de Derechos Basicos de Aprendizaje (DBA) y recursos por area:

- [Coleccion de DBA](https://www.colombiaaprende.edu.co/contenidos/coleccion/derechos-basicos-de-aprendizaje)
- [Ciencias Naturales](https://www.colombiaaprende.edu.co/recurso-coleccion/derechos-basicos-de-aprendizaje-dba-ciencias-naturales)
- [Ciencias Sociales](https://www.colombiaaprende.edu.co/recurso-coleccion/derechos-basicos-de-aprendizaje-dba-ciencias-sociales)
- [Lenguaje](https://www.colombiaaprende.edu.co/recurso-coleccion/derechos-basicos-de-aprendizaje-dba-lenguaje)
- [Matematicas](https://www.colombiaaprende.edu.co/recurso-coleccion/derechos-basicos-de-aprendizaje-matematicas)
- [Ingles para primaria](https://www.colombiaaprende.edu.co/recurso-coleccion/derechos-basicos-de-aprendizaje-dba-ingles-primaria)
- [Transicion](https://www.colombiaaprende.edu.co/recurso-coleccion/derechos-basicos-de-aprendizaje-transicion)

El portal atribuye los recursos al Ministerio de Educacion Nacional (MEN); algunas areas tambien identifican colaboracion con la Universidad de Antioquia. La pagina de Ingles consultada describe cobertura para transicion y primaria, no para secundaria/media. Los metadatos visibles de la coleccion no permiten confirmar por si solos la edicion exacta ni los permisos de reproduccion de cada documento. Antes de importar texto se debe verificar el archivo oficial, su edicion, sus localizadores (pagina o seccion), la atribucion requerida y las condiciones de uso del recurso especifico. Registrar una URL no constituye una verificacion legal ni de autenticidad del texto.

## Formato

El archivo JSON debe tener `formatVersion: 1`, una lista `sources`, y al menos un derecho por fuente. Cada fuente requiere area, titulo, autoridad, URL HTTPS bajo `colombiaaprende.edu.co` o `mineducacion.gov.co`, SHA-256 del documento descargado, nombre de quien verifico el archivo, edicion/version, fecha de verificacion, atribucion y una nota no vacia que documente la revision de uso. Cada derecho requiere codigo oficial, asignatura, grado, texto transcrito fielmente y un localizador dentro del documento verificado. La validacion del dominio y la presencia del hash son controles de trazabilidad, no una verificacion automatica de autenticidad, exactitud o permisos. Una persona debe comparar manualmente el hash, el archivo oficial, la transcripcion y sus condiciones de uso.

Plantilla estructural (los valores entre corchetes son instrucciones, no datos importables):

```json
{
  "formatVersion": 1,
  "sources": [
    {
      "area": "[AREA_CANONICA]",
      "title": "[TITULO_OFICIAL_DEL_RECURSO]",
      "authority": "[AUTORIDAD_Y_COLABORADORES]",
      "sourceUrl": "https://[URL_OFICIAL_VERIFICADA]",
      "sourceDocumentSha256": "[SHA256_DEL_DOCUMENTO_LOCAL]",
      "verifiedBy": "[NOMBRE_O_IDENTIFICADOR_DEL_VERIFICADOR]",
      "edition": "[EDICION_O_VERSION_VERIFICADA]",
      "publishedAt": "[AAAA-MM-DD]",
      "verifiedAt": "[AAAA-MM-DD]",
      "attribution": "[ATRIBUCION_REQUERIDA]",
      "termsUrl": "https://[CONDICIONES_DE_USO_SI_EXISTEN]",
      "rightsNote": "[RESUMEN_DE_PERMISOS_VERIFICADOS]",
      "rights": [
        {
          "code": "[CODIGO_OFICIAL]",
          "subject": "[ASIGNATURA]",
          "gradeLevel": "[GRADO_PRISMA]",
          "statement": "[TEXTO_EXACTO_DEL_DOCUMENTO_OFICIAL]",
          "sourceLocator": "[PAGINA_O_SECCION]"
        }
      ]
    }
  ]
}
```

Los grados aceptados por el importador son `TRANSICION`, `PRIMERO`, `SEGUNDO`, `TERCERO`, `CUARTO`, `QUINTO`, `SEXTO`, `SEPTIMO`, `OCTAVO`, `NOVENO`, `DECIMO` y `ONCE`, que corresponden a la cobertura general indicada por la coleccion. El modelo academico conserva `PRE_JARDIN` y `JARDIN` para otras actividades de la plataforma, pero el importador no los acepta como DBA sin una fuente oficial que verifique esa cobertura. Usa areas canonicas como `CIENCIAS_NATURALES`, `CIENCIAS_SOCIALES`, `LENGUAJE`, `MATEMATICAS`, `INGLES` o `TRANSICION`.

## Validacion e importacion

Desde la raiz del repositorio, ejecuta primero la simulacion:

```powershell
npm --workspace apps/api run dba:import -- --input .\ruta\al\archivo.json
```

La simulacion valida el formato, los duplicados y conflictos contra el catalogo ya almacenado. La salida JSON informa `valid`, `skipped`, `rejected` y el SHA-256 del archivo. Una importacion con rechazos no escribe ningun registro. Los elementos identicos ya importados se omiten; una edicion publicada no se sobrescribe con contenido diferente.

Solo despues de revisar el informe, la fuente, el contenido y sus condiciones de uso, se puede aplicar explicitamente:

```powershell
npm --workspace apps/api run dba:import -- --input .\ruta\al\archivo.json --apply
```

El proceso se conecta a la base configurada en `DATABASE_URL`; confirma que es el entorno local/de pruebas adecuado antes de ejecutar `--apply`. No ejecutes este importador contra staging como parte de esta funcionalidad.

### Importacion automatica en despliegues

`npm --workspace apps/api run dba:seed:official` importa `docs/curriculum/dba-oficial-2016.json` solo si la base no tiene todavia derechos oficiales (aquellos con `sourceId`). Es idempotente y se ejecuta en `render:api:start` despues de las migraciones, por lo que un despliegue nuevo en Render queda con el catalogo cargado. Si el archivo no esta versionado en el repositorio, el seed lo informa y el catalogo permanece vacio.

## Catálogo importado

Origen: PDF publicados por Colombia Aprende (`colombiaaprende.edu.co`). Transcripcion automatica con `pdftotext -raw` y controles de integridad: continuidad de la numeracion por grado, cotejo contra el numero de bloques "Evidencias de aprendizaje" y revision de enunciados truncados.

| Area               | DBA | Edicion    | Documento                                          |
| ------------------ | --- | ---------- | -------------------------------------------------- |
| MATEMATICAS        | 119 | V.2 (2016) | `2026-06/dba_matematicas-min.pdf`                  |
| LENGUAJE           | 88  | V.2 (2016) | `2026-05/dba_lenguaje-min.pdf`                     |
| CIENCIAS_SOCIALES  | 81  | V.1 (2016) | `2026-05/dba_c.sociales-v2_0.pdf`                  |
| CIENCIAS_NATURALES | 54  | V.1 (2016) | `2026-05/dba_c.naturales-min.pdf`                  |
| TRANSICION         | 3   | V.1 (2016) | `2026-06/dba_transicion-min_0.pdf`                 |
| INGLES             | 25  | V.1 (2016) | `2026-06/dba-transicion-y-primaria_ingles-min.pdf` |

Los SHA-256 quedan dentro del JSON y en la base de datos, junto con `verifiedBy`. Este ultimo campo registra que la extraccion fue automatica y que la revision humana de la transcripcion sigue pendiente.

### Derechos de uso

Los PDF no declaran una licencia explicita de redistribucion. El campo `rightsNote` de cada fuente lo dice y conserva la atribucion al MEN y a la Universidad de Antioquia. Antes de publicar el catalogo fuera de la plataforma institucional hay que confirmar los permisos con el MEN; la importacion no constituye una autorizacion legal.

## Plantilla de fuentes

`docs/curriculum/dba-sources.template.json` reune las seis fuentes oficiales de la coleccion con los campos que deben completarse. La plantilla **no es importable** mientras conserves los marcadores `<...>`: falta calcular el SHA-256 del documento descargado, registrar la verificacion y transcribir los derechos. Para comprobar el estado sin escribir nada:

```powershell
npm --workspace apps/api run dba:import -- --input .\docs\curriculum\dba-sources.template.json
```

Un `rejected` mayor que cero indica campos pendientes; corrige el archivo y repite la simulacion antes de usar `--apply`. La plantilla no reemplaza la revision humana exigida arriba.

## Uso dentro del producto

Los DBA oficiales se importan como referencias globales aprobadas e inmutables. Los DBA personalizados se guardan bajo una institucion y comienzan como borrador; el docente autor puede editar y enviar a revision desde Planeacion curricular y DBA. Un administrador institucional o un docente designado como revisor puede aprobar, devolver con comentario o archivar. El sistema conserva versiones y eventos de auditoria. Los docentes consultan referencias oficiales, registros institucionales aprobados y sus propios borradores; los revisores ven solicitudes pendientes de su institucion. La asignacion de revisor se administra en `/admin/curriculum/revisores` o mediante `/api/admin/curriculum/reviewers`.

Los docentes pueden asociar DBA del mismo grado a una planeacion o tarea, y filtrar el catalogo por area, asignatura y texto. El seguimiento reporta tareas vinculadas y calificaciones registradas; no estima dominio, no clasifica estudiantes y no recalcula notas. No se eliminan DBA personalizados desde la API: se archivan para preservar el historial academico.
