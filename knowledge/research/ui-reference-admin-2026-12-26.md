# Owner overview and monitoring

Reviewed 2026-12-26. Product interfaces may change.

- [Grafana dashboards](https://grafana.com/docs/grafana/latest/dashboards/use-dashboards/) expose the current time range and refresh controls. Keep the range beside the plot and the source timestamp above it. Do not let a refresh initiate collection.
- [Prometheus staleness](https://prometheus.io/docs/prometheus/latest/querying/basics/#staleness) distinguishes missing samples from values. Remove the healthy display after a missed freshness deadline, including on reconnect.
- [Datadog time frames](https://docs.datadoghq.com/dashboards/guide/custom_time_frames/) distinguish sliding and growing periods. Use a bounded sliding window in the browser, with gaps across missed samples. Do not imply daily history for a newly opened page.

The owner-approved preview uses the OVC public assets, warm palette, Golos Text and separate overview and monitoring views. The first private cut restricts navigation to those two screens. Keep the server selector above the metrics and surface incidents before the plot on a phone.
