# Lecturas automáticas y consultas del historial

La versión anterior abría las ventas recientes y, al recibirlas o tras un segundo,
abría también un listener de toda la colección de ventas. Además, movimientos y
auditoría se escuchaban completos. Volver a abrir la app podía volver a consultar
esas colecciones grandes. Reiniciar el transporte por una conexión lenta añadía
otra fuente de reconexiones.

## Consultas automáticas

- Ventas: últimas 80 por fecha y últimas 100 por actualización.
- Día de caja: todas las ventas del día local, con consultas separadas para fechas
  ISO y `Timestamp`. La fecha cambia a medianoche sin reiniciar las otras consultas.
- Movimientos de stock: últimos 100 por fecha.
- Auditoría: últimos 100 por fecha del evento.
- Productos, clientes, personal, turnos y demás tablas operativas conservan sus
  consultas completas para no truncar existencias, saldos o turnos abiertos.

No hay una consulta completa automática del archivo de ventas. Los registros
que ya existen en la base POS no se eliminan por salir de una consulta limitada.
Un error de índice o permiso no provoca una consulta de respaldo sin límites.
Las suscripciones que fallan se reintentan sin duplicar las que siguen activas.

Se habilita la persistencia del SDK con `synchronizeTabs:true` antes de hacer
consultas. Si el navegador no la permite, se conserva la base POS y el SDK usa
memoria. Volver al foco no deshabilita y habilita la red; sólo una recuperación
real del evento `online` solicita habilitarla.

## Historial por solicitud

En Sincronización se añade **Consultar historial antiguo de la nube**. Cada
pulsación consulta como máximo 200 registros de ventas, movimientos o auditoría.
El recorrido usa un cursor por ID de documento; no emplea offsets y sólo avanza
después de guardar los datos nuevos localmente. Si falla el guardado, el reintento
vuelve a confirmar esos datos antes de avanzar. Una doble pulsación comparte la
misma petición. Cambiar a modo local descarta una respuesta tardía.

El detalle de un cliente permite consultar hasta 200 de sus movimientos por ID,
con cursor para las siguientes páginas, sin abrir el archivo de todos los clientes.
No se asignan consumos antiguos sin ID a un cliente sólo por coincidencia de nombre.

Los reportes utilizan los registros disponibles en el equipo. En una caja nueva,
o tras una ausencia con más cambios que la ventana automática, puede ser necesario
consultar las páginas antiguas antes de generar un informe histórico completo.
Las páginas sólo añaden/actualizan registros locales; no crean operaciones nuevas
de venta, abono o ajuste. No se calculan abonos reales a partir de la diferencia
entre consumos disponibles y saldo del cliente.

## Cuota de lectura y escritura

Se guardan pausas separadas para lectura y escritura, con el proyecto y la ruta
del negocio. Recargar la app no elimina la pausa y una respuesta ajena no la
levanta antes de tiempo. Cada pausa dura al menos cinco minutos.

Agotar lecturas no bloquea por sí solo los envíos. Si ya existe una ruta cuya
migración fue verificada, la cola puede reanudar escrituras sin abrir consultas
de localización. Una ruta desconocida o perteneciente a otro proyecto no se
adivina. Si Firebase rechaza también las escrituras, la cola permanece durable
y se espera la pausa correspondiente.

El código no cambia límites, plan, reglas ni facturación. Tampoco elimina ventas
antiguas ni restaura automáticamente deudas. Un límite agotado no se repone al
publicar esta versión.

## Validación de consultas

La prueba utiliza 35.000 ventas sintéticas (1.000 del día, incluidas fechas
`Timestamp`), 8.000 movimientos, 800 auditorías y 1.960 documentos en las otras
tablas. Con la ruta ya verificada:

| Documentos devueltos al abrir | Referencia | v12 |
| --- | ---: | ---: |
| Escenario sintético de inicio | 45.840 | 3.340 |

La reducción del escenario es aproximadamente 92,7 %. Los 1.000 registros del
día aparecen completos y se recibe una edición de una venta antigua por su
actualización. Volver veinte veces al foco no añade consultas, lecturas ni
reinicios de red en la prueba.

La métrica cuenta documentos devueltos por un simulador de consultas; no mide
la factura real de Firebase. Reglas, índices, volumen del día, número de equipos
y otras aplicaciones pueden añadir consumo. No se garantiza permanecer en la
cuota Spark con cualquier carga.

Pasaron 143 comprobaciones (127 existentes adaptadas al contrato de consultas y
16 nuevas). La evidencia está en `docs/mediciones-lecturas-controladas/`.
Las pruebas bloquean tráfico externo y no escriben en Firestore del negocio.
La PWA v12 añade `cloud-read-policy.js`; IndexedDB POS conserva el esquema v3.
