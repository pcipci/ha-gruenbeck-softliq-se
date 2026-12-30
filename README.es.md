[English](README.md) · [Deutsch](README.de.md) · [Русский](README.ru.md) · [Français](README.fr.md) · **Español** · [Italiano](README.it.md)

<p align="center"><img src="images/logo.png" alt="Soft water for Home Assistant" width="300"></p>

# Grünbeck softliQ SE para Home Assistant

[![HACS](https://img.shields.io/badge/HACS-Custom-orange.svg)](https://github.com/hacs/integration)
[![Release](https://img.shields.io/github/v/release/pcipci/ha-gruenbeck-softliq-se)](https://github.com/pcipci/ha-gruenbeck-softliq-se/releases)
[![Validate](https://github.com/pcipci/ha-gruenbeck-softliq-se/actions/workflows/validate.yml/badge.svg)](https://github.com/pcipci/ha-gruenbeck-softliq-se/actions/workflows/validate.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Tu descalcificador en Home Assistant: cuánta agua blanda queda, cuánto consume la casa, cuándo toca la sal o el mantenimiento. Con una tarjeta que lo muestra todo en una imagen.**

| El descalcificador de un vistazo | Agua, sal y cal a lo largo del tiempo | Tu contador de agua, leído en una foto |
|:---:|:---:|:---:|
| <img src="images/card.png" alt="El descalcificador de un vistazo" width="260"> | <img src="images/card-chart.png" alt="Agua, sal y cal a lo largo del tiempo" width="260"> | <img src="images/card-meter-total.png" alt="Tu contador de agua, leído en una foto" width="260"> |

## De un vistazo

| | |
|---|---|
| **Equipos** | softliQ SE21 probado, SE18 y SE24 deberían funcionar. Otras series, como softliQ SD, no se han probado |
| **Conexión** | nube de Grünbeck con la cuenta de la aplicación. Los equipos no tienen interfaz local |
| **Valores nuevos** | cada 10 minutos, a petición cada 30 segundos durante 5 minutos. Si se consulta siempre más rápido, la nube no entrega nada nuevo de 1 a 3 horas, tampoco en la aplicación |
| **Obtienes** | unas 55 entidades, una tarjeta, notificaciones y un sensor para el panel de Energía |
| **Necesitas** | Home Assistant con HACS y un descalcificador conectado a la aplicación de Grünbeck |
| **Idiomas** | inglés y alemán |

## Funciones

* **Mediciones:** capacidad restante, caudal, regeneración, errores y aviso de sal, además de los valores diarios de agua, sal y cal.
* **Consumo de agua** para el panel de Energía, calculado a partir de la capacidad restante.
* **Ajustes** como en la aplicación: iQ-Mode, señal acústica, anillo LED.
* **Mantenimiento, inspección y relleno de sal:** fechas, historial y duración estimada de la sal.
* **Contador de agua:** se ajusta al contador real, si se desea con una foto. La foto se lee en el navegador y no se sube. Todos los ajustes aparecen en una lista con su desviación.
* **Tarjeta** `custom:gruenbeck-card` con una imagen del equipo, gráficos y controles, sin configuración.
* **Notificaciones** con una plantilla de automatización incluida.
* **Conservar las estadísticas antiguas:** al cambiar desde otra integración de Grünbeck, las curvas a largo plazo continúan.

## Instalación

¿Ya usas otra integración de Grünbeck? Lee primero [Cambiar desde otra integración](#cambiar-desde-otra-integración).

1. En HACS, en **Repositorios personalizados**, añade `https://github.com/pcipci/ha-gruenbeck-softliq-se` con la categoría **Integración**.

   [![HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=pcipci&repository=ha-gruenbeck-softliq-se&category=integration)
2. Descarga la integración y reinicia Home Assistant.
3. **Ajustes → Dispositivos y servicios → Añadir integración**, busca **Grünbeck softliQ SE**.
4. Inicia sesión con tu cuenta de Grünbeck, con la dirección de correo exacta del registro (`@googlemail.com` no es `@gmail.com`), y elige el equipo.

## Cambiar desde otra integración

Haz primero una copia de seguridad de Home Assistant.

* **Desde [hagruenbeck_cloud](https://github.com/p0l0/hagruenbeck_cloud):** elimina la integración, desinstálala en HACS y reinicia. Las dos no funcionan juntas. Después instala y añade esta. La configuración muestra las curvas antiguas a largo plazo y ofrece continuarlas.
* **Desde [gruenbeck_cloud_se](https://github.com/sventiffe/gruenbeck_cloud_se):** cambia solo el repositorio en HACS y reinicia. La entrada, las entidades y las estadísticas se mantienen. Si ya eliminaste la entrada, añade de nuevo la integración: las entidades recuperan sus identificadores; si no, se ofrecen las curvas antiguas como arriba.

Se hace solo unos minutos después de la configuración. Los totales siguen sin saltos y las curvas antiguas no se modifican. También es posible más tarde en la configuración de la integración (**Configure → Take over old statistics**). Hay que adaptar las automatizaciones y los paneles que usan identificadores antiguos. Detalles: [docs/OLD_STATISTICS.md](docs/OLD_STATISTICS.md) (en inglés).

## Tarjeta para el panel

Añade una tarjeta de tipo `custom:gruenbeck-card` (en la lista: **Grünbeck softener**). Al tocar las partes de la imagen se abren los gráficos, la sal, las regeneraciones y el mantenimiento. La nube entrega el caudal solo cada 10 minutos. Si otro equipo lo mide en tiempo real, por ejemplo una protección contra fugas, la tarjeta puede mostrar [su sensor](docs/card.md#a-faster-flow-rate-sensor): opción *Flow rate sensor* (`flow_rate_entity`).

## Ayuda y licencia

Más información en inglés: [tarjeta](docs/card.md), [entidades y acciones](docs/entities.md), [notificaciones](docs/notifications.md), [preguntas y respuestas](FAQ.md), [instalación](INSTALL.md).

Informa de los errores [aquí](https://github.com/pcipci/ha-gruenbeck-softliq-se/issues) y adjunta el archivo de diagnóstico. Los datos de acceso y los números de serie están ocultos.

Licencia: [MIT](LICENSE). El proyecto empezó como continuación de una integración de Sven Tiffe, véase [NOTICE.md](NOTICE.md). No está afiliado a Grünbeck ni cuenta con su soporte.
