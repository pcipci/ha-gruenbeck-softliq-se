# What we know about the cloud

Notes for developers, found out by trying on a softliQ SE21. There is no official description. The code is in [`cloud.py`](../custom_components/gruenbeck_cloud_se/cloud.py); the login comes from the library `pygruenbeck_cloud`.

All paths are below `/api/devices/{id}/`.

| Request | What it does | Wakes the softener |
|---|---|---|
| `POST realtime/refresh`, `POST realtime/enter`, `GET update`, `POST realtime/leave`, `POST realtime/off` | Current values. The five belong together and in this order, otherwise `update` answers with old values | yes |
| `GET` of the device | Name, model, software, errors, dates | no |
| `GET parameters`, `PATCH parameters` | Read and change settings. A change shows up as pending until the softener has fetched it | no |
| `GET measurements/…` | Water, salt and lime per day, only for days that are over | no |
| `POST regenerate` | 404 on the SE series | |

Things to know:

* An answer with status 200 says nothing about its age. Too many requests lead to old values, not to an error. The limits are in the [FAQ](../FAQ.md#why-only-every-10-minutes).
* `mrescapa1` is 0 during a regeneration. `mflow1` is in L/min, `mcountwater1` in whole m³, `msaltusage` in whole kg.
* `mtemp` and the values of exchanger 2 mean nothing on the SE series.
* The type is 100 plus the size: 121 is an SE21.
