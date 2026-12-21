# Origin and licence

This project started as a fork of
[sventiffe/gruenbeck_cloud_se](https://github.com/sventiffe/gruenbeck_cloud_se)
by Sven Tiffe, who wrote the first versions of the integration (up to 0.1.9).
The commit history keeps his authorship.

* The MIT licence in [LICENSE](LICENSE) covers everything added in this
  repository after that point: the extended integration, the dashboard card,
  the notification blueprint, the documentation and the tests.
* The original repository does not contain a licence file. A request to add one
  (issue [#12](https://github.com/sventiffe/gruenbeck_cloud_se/issues/12)) has
  not been answered. Parts that stem from the original code are therefore
  used with attribution and in good faith. If the original author objects, or
  adds a licence, this repository follows that: affected parts are removed,
  rewritten or relicensed accordingly.
* Third-party components: the integration uses
  [`pygruenbeck_cloud`](https://pypi.org/project/pygruenbeck-cloud/) (installed
  by Home Assistant, not part of this repository). The card is built with
  esbuild at development time only.

This project is not affiliated with, endorsed by or supported by Grünbeck.
