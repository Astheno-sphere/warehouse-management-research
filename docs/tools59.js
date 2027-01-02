/* Connected-tools board: reads tool-registry.json (46 tools) into the
   Systems tab, GPT studio53 design language. Additive only; on fetch
   failure the stage shows a plain note and the page keeps working. */
(function () {
  var host = document.getElementById('tools59');
  if (!host) return;
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  fetch('tool-registry.json')
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (data) {
      var tools = data.tools || [];
      var counts = { FIRED: 0, GENERATED: 0, UNAVAILABLE: 0 };
      tools.forEach(function (t) { counts[t.status_ceiling] = (counts[t.status_ceiling] || 0) + 1; });
      var cats = {};
      tools.forEach(function (t) { (cats[t.category] = cats[t.category] || []).push(t); });
      var html = '<p class="tools59-summary"><strong>' + tools.length + ' tools connected</strong> · ' +
        '<span class="t59 fired">' + counts.FIRED + ' FIRED</span> ' +
        '<span class="t59 generated">' + counts.GENERATED + ' GENERATED</span> ' +
        '<span class="t59 unavailable">' + counts.UNAVAILABLE + ' UNAVAILABLE</span></p>' +
        '<p>FIRED = executed with a smoke operation. GENERATED = adapter, channel or contract wired, runtime or licence blocker named. Channels: MQTT, ROS 2, OPC UA, VDA 5050, WMS, telemetry UDP, OpenTelemetry. MCP: tool_registry, channel_emit_tool.</p>';
      Object.keys(cats).sort().forEach(function (cat) {
        html += '<h3 class="tools59-cat">' + esc(cat) + '</h3><div class="tools59-grid">';
        cats[cat].forEach(function (t) {
          html += '<article class="tools59-card"><header><strong>' + esc(t.name) + '</strong>' +
            '<span class="t59 ' + esc(t.status_ceiling.toLowerCase()) + '">' + esc(t.status_ceiling) + '</span></header>' +
            '<small>' + esc(t.channel) + ' · ' + esc(t.licence) + '</small>' +
            (t.blocker ? '<p>' + esc(t.blocker) + '</p>' : '<p>Executed in probe environment.</p>') +
            '</article>';
        });
        html += '</div>';
      });
      host.innerHTML = html;
    })
    .catch(function () {
      host.innerHTML = '<p>Tool registry could not be loaded here. The adapters and limitations above still apply.</p>';
    });
})();
