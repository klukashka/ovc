# Program lesson materials: rendered-screen review

On 2026-12-15 a synthetic student opened an individual published lesson in the built-in browser on the local OVC stack. Its mixed material list contained a three-page PDF, a three-slide PPTX, a two-slide ODP and a 25-second MP4. The student opened each document and navigated to page two. The video played, sought to five seconds and reopened paused at that position. The original file requests returned HTTP 206 and matched all four uploaded fixtures byte for byte. A draft unlink preserved the student's published material. Republishing removed it and the previously working original route returned HTTP 404.

The rendered review caught untranslated material labels on direct student navigation. The material panel loads the labels for the student-facing view on entry. The final screen showed the Russian heading and accessible download names. This review used the local built-in browser at viewport widths of 751 and 1280 pixels. The evidence above covers the local implementation. Pilot load measurements remain pending.

With the stock worker, a student also navigated from Home through My programs to the published lesson, expanded the PPTX, moved from slide 1 to 2, collapsed it and opened the inline MP4 player. The original-content and preview-page endpoints both returned 404 after republishing without the cached PDF.

After separating the paged-list code and labels, a fresh student visit to My tutors exposed untranslated Russian column labels. Restoring the labels in the feature catalogue and reloading the page showed the tutor and action columns, tutor code field and accessible action names in Russian. Expanding the second tutor showed both subjects and the profile description.
