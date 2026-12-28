[English](README.md) · [Deutsch](README.de.md) · [Русский](README.ru.md) · [Français](README.fr.md) · **Español** · [Italiano](README.it.md)

# Grünbeck softliQ SE para Home Assistant

Una integración para los descalcificadores **Grünbeck softliQ SE** (SE18, SE21, SE24) conectados a la nube, con una tarjeta para el panel. Continúa [gruenbeck_cloud_se](https://github.com/sventiffe/gruenbeck_cloud_se) de Sven Tiffe (véase [NOTICE.md](NOTICE.md)).

Esta página resume lo esencial. Todas las entidades, los intervalos de consulta y la solución de problemas están en el [README en inglés](README.md). Las entidades y la tarjeta están disponibles en inglés y alemán.

> [!WARNING]
> **Solo a través de la nube:** los equipos no tienen interfaz local. Si se consultan durante mucho tiempo más de una vez por minuto, la nube deja de entregar datos nuevos de 1 a 3 horas, también en la aplicación de Grünbeck. El intervalo predeterminado es de 10 minutos.

## Funciones

* **Mediciones:** capacidad restante, caudal, regeneración, errores y aviso de sal, además de los valores diarios de agua, sal y cal.
* **Consumo de agua** para el panel de Energía, calculado a partir de la capacidad restante.
* **Ajustes** como en la aplicación: iQ-Mode, señal acústica, anillo LED.
* **Mantenimiento, inspección y relleno de sal:** fechas, historial y duración estimada de la sal.
* **Contador de agua:** se ajusta al contador real, si se desea con una foto. La foto se lee en el navegador y no se sube.
* **Tarjeta** `custom:gruenbeck-card` con una imagen del equipo, gráficos y controles, sin configuración.
* **Notificaciones** con una plantilla de automatización incluida.
* **Conservar las estadísticas antiguas:** al cambiar desde otra integración de Grünbeck, las curvas a largo plazo continúan.

## Equipos

Probado con el softliQ SE21. Los SE18 y SE24 deberían funcionar; otras series, como softliQ SD, no se han probado.

## Instalación

¿Ya usas otra integración de Grünbeck? Lee primero [Cambiar desde otra integración](#cambiar-desde-otra-integración).

1. En HACS, en **Repositorios personalizados**, añade `https://github.com/pcipci/ha-gruenbeck-softliq-se` con la categoría **Integración**.
2. Descarga la integración y reinicia Home Assistant.
3. **Ajustes → Dispositivos y servicios → Añadir integración**, busca **Grünbeck softliQ SE**.
4. Inicia sesión con tu cuenta de Grünbeck, con la dirección de correo exacta del registro (`@googlemail.com` no es `@gmail.com`), y elige el equipo.

## Cambiar desde otra integración

Haz primero una copia de seguridad de Home Assistant.

* **Desde [hagruenbeck_cloud](https://github.com/p0l0/hagruenbeck_cloud):** elimina la integración, desinstálala en HACS y reinicia. Las dos no funcionan juntas. Después instala y añade esta. La configuración muestra las curvas antiguas a largo plazo y ofrece continuarlas.
* **Desde [gruenbeck_cloud_se](https://github.com/sventiffe/gruenbeck_cloud_se):** cambia solo el repositorio en HACS y reinicia. La entrada, las entidades y las estadísticas se mantienen. Si ya eliminaste la entrada, añade de nuevo la integración: las entidades recuperan sus identificadores; si no, se ofrecen las curvas antiguas como arriba.

Se hace solo unos minutos después de la configuración. Los totales siguen sin saltos y las curvas antiguas no se modifican. También es posible más tarde en la configuración de la integración (**Configure → Take over old statistics**). Hay que adaptar las automatizaciones y los paneles que usan identificadores antiguos. Detalles: [docs/OLD_STATISTICS.md](docs/OLD_STATISTICS.md) (en inglés).

## Tarjeta para el panel

<img src="images/card.png" alt="Tarjeta para el panel" width="420">

Añade una tarjeta de tipo `custom:gruenbeck-card` (en la lista: **Grünbeck softener**). Al tocar las partes de la imagen se abren los gráficos, la sal, las regeneraciones y el mantenimiento. La nube entrega el caudal solo cada 10 minutos. Si otro equipo lo mide en tiempo real, por ejemplo una protección contra fugas, la tarjeta puede mostrar [su sensor](docs/card.md#a-faster-flow-rate-sensor): opción *Flow rate sensor* (`flow_rate_entity`).

Opciones: [docs/card.md](docs/card.md) (en inglés).

## Ayuda y licencia

Informa de los errores [aquí](https://github.com/pcipci/ha-gruenbeck-softliq-se/issues) y adjunta el archivo de diagnóstico. Los datos de acceso y los números de serie están ocultos. El código añadido aquí tiene la [licencia MIT](LICENSE). Este proyecto no está afiliado a Grünbeck ni cuenta con su soporte.
