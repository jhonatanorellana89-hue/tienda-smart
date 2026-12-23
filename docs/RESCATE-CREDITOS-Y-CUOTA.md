# Rescate de registros de crédito del equipo

Cuando faltan créditos recientes, un respaldo normal sólo conserva el estado
visible de la aplicación y su cola. No incluye necesariamente la instantánea
antigua de IndexedDB ni las copias de compatibilidad de localStorage.

La nueva opción **Sincronización → Rescatar créditos del equipo** utiliza el
control de acceso por clave existente y descarga las fuentes por separado:

- Clientes, ventas, auditoría y cola que conserva la pantalla.
- Clientes, ventas, auditoría y cola guardados en IndexedDB.
- Instantáneas anteriores que aún existan en el almacén `snapshots`.
- Respaldos anteriores y de emergencia que aún existan en localStorage.
- Confirmaciones, último comprobante local y diagnóstico de sincronización.

Las lecturas de IndexedDB utilizan transacciones `readonly`. No se fusionan
cuentas ni se elige el saldo más alto. No se reactiva un cliente, se genera
una deuda o se reenvía una cola al exportar. Se conserva el origen de cada
registro para comparar diferencias y fechas antes de restaurar.

Se excluyen la sesión, los registros de personal y campos de contraseñas/PIN.
Los nombres e importes del negocio siguen siendo información privada: el
archivo debe compartirse sólo con quien realizará la recuperación. No publicar
respaldos ni archivos de rescate en GitHub.

El archivo tiene formato `TIENDASMART_CREDIT_RESCUE_V1`, marcado `notForImport`.
Se comprime en `.json.gz` cuando el navegador admite gzip, con alternativa JSON
si la compresión no está disponible. Una lectura fallida conserva las otras
fuentes y marca el resultado como parcial, con sus errores. El formato no debe
importarse como si fuera un respaldo completo de la aplicación.

## Cuota de nube

Firestore puede responder `RESOURCE_EXHAUSTED`, `resource-exhausted`, código 429
o `Quota exceeded`. La aplicación muestra **Cuota de nube agotada** y avisa de
que los saldos disponibles pueden estar desactualizados. No confunde ese estado
con una confirmación de sincronización.

Se conserva la cola y se pausa el envío y la reconexión automática al menos
cinco minutos. Una respuesta válida del servidor permite reanudar la conexión.
El aviso no cambia límites, reglas, facturación ni permisos del proyecto.
La causa concreta y el restablecimiento de la cuota deben comprobarse en la
consola de Firebase por quien administra ese proyecto.

La respuesta de cuota observada durante el diagnóstico no prueba por sí sola
qué ocurrió en una fecha anterior ni quién modificó una cuenta.

## Recuperación

1. Conservar el respaldo normal antes de actualizar o cerrar una caja real.
2. Recibir la actualización v11 con Internet, sin borrar datos del navegador.
3. En el equipo donde se registraron los créditos, exportar el rescate. Repetir
   en otras cajas que puedan conservar una versión distinta.
4. Comparar los registros por ID, fecha y fuente. Verificar abonos, anulaciones,
   traspasos y duplicados antes de elegir el saldo actual.
5. Preparar una restauración limitada a las cuentas identificadas y confirmadas.

El rescate recupera lo que aún exista en ese navegador. No reconstruye registros
que hayan desaparecido de todas las fuentes ni sustituye los abonos ausentes.
Las ventas históricas no deben sumarse directamente como deuda pendiente.

## Verificación

Las pruebas usan perfiles nuevos y datos sintéticos, bloquean conexiones
externas y no modifican Firestore del negocio. Pasaron 127 comprobaciones: 115 previas y 12 nuevas. La evidencia está en
`docs/mediciones-rescate-creditos/`. La nueva suite verifica fuentes
discrepantes sin sobrescrituras; gzip y JSON alternativo; exclusión de sesión y
PIN incluso en instantáneas serializadas; fallos parciales; descarga por botón;
doble ejecución; control de acceso; aviso de cuota; cola durable y pausa de
reintentos, y reanudación tras respuesta del servidor.

La PWA v11 conserva juntos `index.html`, `pos-offline.js`, `credit-rescue.js` y
`service-worker.js`. La estructura de IndexedDB permanece en v3.
