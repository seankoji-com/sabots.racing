mergeInto(LibraryManager.library, {
  TomTomUpdate: function(address, count) {
    if (!window.tomTomUpdate) return 0;
    var start = address >>> 2;
    return window.tomTomUpdate(HEAPF32.subarray(start, start + count));
  },
  TomTomDrawn: function(tick, boats, width, height, samples, reflections) {
    if (window.tomTomDrawn) window.tomTomDrawn(tick, boats, width, height, samples, reflections);
  }
});
