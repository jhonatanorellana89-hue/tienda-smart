# Créditos por mes y copia de rescate

La carga automática limitada conserva el día operativo y los cambios recientes.
Una caja nueva o sin el historial guardado puede no tener todas las ventas de un
mes anterior. Además, la lista habitual de clientes sólo muestra cuentas activas;
los consumos de cuentas archivadas siguen siendo parte del historial.

La opción **Clientes y Créditos → Créditos por mes y rescate** utiliza la clave
de acceso existente y permite consultar los movimientos por mes, incluidas las
cuentas archivadas. Las ventas anuladas se cuentan por separado y sólo se muestran
al seleccionar la casilla correspondiente. La tabla pagina cada 80 registros.

## Fuentes y alcance

- Registro de esta caja: venta que existe en el estado operativo del equipo.
- Respaldo pendiente de validar: copia conservada de un archivo de rescate mensual.
- Versiones distintas: el estado operativo y la copia del respaldo no coinciden.

La versión operativa prevalece por ID: una anulación, cambio de pago o cambio de
mes que ya existe localmente no se revierte por abrir una copia anterior. No se
deduce la deuda pendiente a partir de los consumos del mes. Las cuentas no se
reactivan, no se suman ventas al saldo y no se modifican existencias.

Abrir esta vista y guardar un rescate no consulta Firestore ni crea operaciones
de envío. Se mantiene la carga limitada de v12. Las consultas explícitas por cliente
e historial en Sincronización siguen disponibles cuando la nube permita leer.

## Archivo de rescate mensual

Formato admitido: `TIENDASMART_CREDIT_MONTH_RESCUE_V1`, JSON o JSON gzip. Indica
proyecto, mes, fecha y referencia del respaldo fuente, junto con listas separadas
de créditos conservados y ventas anuladas. No es un respaldo general para importar
como estado operativo de la tienda.

Se comprueban proyecto, mes, IDs únicos, fechas, importes numéricos y separación
de anulaciones. El lector limita a 5 MB tanto el archivo como la salida descomprimida.
Los datos se presentan como texto; el contenido del archivo no se ejecuta.

Después de seleccionar el archivo se muestra su alcance. Sólo al pulsar
**Guardar copia de rescate en este equipo** se guarda evidencia en claves de `meta`
por proyecto y mes, con el esquema IndexedDB POS v3 existente. No se escribe en
`sales`, `customers` ni `pendingOps`. Si falla la escritura, la copia previa permanece
intacta y la interfaz informa del error. Reimportar el mismo archivo no duplica IDs.

Los respaldos JSON normales incluyen las copias mensuales en sus metadatos. El
rescate extendido también las conserva, excluyendo los campos de personal/PIN
como antes. Si no se puede leer esa evidencia durante una exportación normal,
el estado operativo se exporta igualmente y se declara la lectura fallida.

Conservar el archivo mensual original. Los archivos del negocio deben compartirse
de forma privada; no se publican en este repositorio.

## Límites

Una copia muestra lo que existía en la fecha de su respaldo. No acredita todos
los abonos ni reconstruye movimientos que falten de todas las fuentes disponibles.
Antes de restaurar datos operativos en la nube hay que contrastar versiones,
anulaciones y cambios posteriores. El visor no convierte una copia histórica en
un nuevo cargo al cliente ni resuelve una cuota agotada de Firebase.

## Validación

Las pruebas cubren límites mensuales UTC/Colombia y `Timestamp`, cuentas archivadas,
persistencia y recarga de la evidencia separada, prioridad de cambios/anulaciones
operativas, archivos inválidos, fallos de escritura, reimportación, exportación
normal y extendida, contenido HTML tratado como texto, gzip, paginación y carreras
entre cambios de mes. Se bloquea la red externa y se utilizan datos sintéticos.

La PWA v13 añade `credit-month.js` y mantiene el esquema POS v3 y las consultas
controladas de v12.

Resultado: **158 pruebas aprobadas** en 13 suites, incluidas 15 específicas del
visor mensual, sin errores de página ni solicitudes externas. El caso de 35.000
ventas pagadas comprueba que sólo se formateen las fechas de los créditos y que
el índice se actualice al recibir un nuevo registro. Resultados sintéticos en
[`mediciones-creditos-mensuales`](./mediciones-creditos-mensuales/).
