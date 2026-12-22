// Official study plans a user can add as a career in one tap. One array of course names per semester.
(function (root) {
  const PLANES = [
    {
      id: 'derecho-chile',
      name: 'Derecho',
      kind: 'derecho',
      // Union of the law curricula of UNAB (DUN°11-2022), UChile, UdeC, UDP, UAH and USS (2027): every course found in at
      // least two of them, once. Equivalent courses keep the UNAB name, which the bundled cards and exams are keyed on.
      semesters: [
        ['Habilidades Comunicativas', 'Introducción al Derecho', 'Historia del Derecho', 'Instituciones Políticas y Derecho Constitucional Orgánico', 'Derecho Romano'],
        ['Nociones de Economía', 'Teoría de los Derechos y Acciones Constitucionales', 'Fundamentos de Derecho Privado', 'Interpretación y Argumentación', 'Inglés I'],
        ['Pensamiento Crítico', 'Derechos Fundamentales', 'Negocio Jurídico y Teoría General de las Obligaciones', 'Derecho Procesal Parte General', 'Filosofía del Derecho', 'Inglés II'],
        ['Fundamentos del Derecho Comercial y Teoría General de los Títulos de Crédito', 'Derecho Internacional Público', 'Derecho de los Bienes', 'Normas Comunes a Todo Procedimiento', 'Derecho Económico', 'Inglés III'],
        ['Principios Fundamentales del Derecho Penal y de la Pena', 'Derecho Administrativo I', 'Cumplimiento e Incumplimiento de las Obligaciones Contractuales', 'Procedimientos Declarativos', 'Seminario de Integración', 'Inglés IV'],
        ['Derecho Societario', 'Parte General del Derecho Penal', 'Derecho Administrativo II', 'Responsabilidad Extracontractual', 'Derecho Laboral', 'Ejecución y Recursos'],
        ['Derecho Tributario', 'Parte Especial del Derecho Penal', 'Contratos', 'Destrezas de Asesoría Legal', 'Derecho Procesal Penal', 'Derecho, Innovación y Tecnología', 'Derecho Colectivo del Trabajo'],
        ['Litigación Oral', 'Ética Profesional', 'Derecho de Familia', 'Redacción Forense', 'Negociación y Mediación', 'Seminario de Doctrina y Jurisprudencia', 'Derecho de la Seguridad Social'],
        ['Electivo I', 'Seminario de Investigación', 'Derecho Sucesorio', 'Consultorio Jurídico I', 'Derecho, Género e Inclusión', 'Derecho Internacional Privado', 'Derecho Concursal'],
        ['Electivo II', 'Electivo III', 'Electivo IV', 'Consultorio Jurídico II', 'Actividad Final de Graduación', 'Derecho Ambiental'],
      ],
    },
    {
      id: 'medicina-unab',
      name: 'Medicina',
      kind: 'medicina',
      // Plan D.U.N° 54-2024, in force since the first semester of 2025, same curriculum on every UNAB campus.
      semesters: [
        ['Fundamentos de la Medicina I', 'Bases Morfológicas y Estructurales I', 'Biología Celular', 'Química General y Orgánica', 'Razonamiento Matemático Aplicado a la Medicina', 'Habilidades Comunicativas'],
        ['Fundamentos de la Medicina II', 'Bases Morfológicas y Estructurales II', 'Genética y Biología Molecular Humana', 'Bioestadística', 'Física Aplicada a la Medicina'],
        ['Psicología Médica', 'Bases Funcionales I', 'Microbiología y Parasitología', 'Epidemiología', 'Inglés I'],
        ['Bases Funcionales II', 'Medicina Familiar y Comunitaria', 'Medicina y Sociedad', 'Salud Pública', 'Inglés II'],
        ['Semiología', 'Bases Funcionales III', 'Farmacología', 'Integrador I', 'Inglés III'],
        ['Ética Médica', 'Clínica Médico Quirúrgica I', 'Neurología', 'Gestión en Salud', 'Métodos de Investigación', 'Inglés IV'],
        ['Clínica Médico Quirúrgica II', 'Dermatología', 'Otorrinolaringología', 'Psiquiatría', 'Medicina Basada en la Evidencia'],
        ['Clínica Médico Quirúrgica III', 'Traumatología y Ortopedia', 'Oftalmología', 'Urología', 'Medicina Legal y Forense', 'Pensamiento Crítico'],
        ['Pediatría y Cirugía Infantil', 'Obstetricia y Ginecología', 'Integrador II'],
        ['Internado de Pediatría', 'Internado de Obstetricia y Ginecología'],
        ['Internado de Cirugía', 'Internado de Medicina Interna'],
        ['Internado de Medicina Rural y Comunitaria', 'Internado de Psiquiatría', 'Internado Electivo', 'Integrador III'],
      ],
    },
    {
      id: 'civil-informatica-unab',
      name: 'Ingeniería Civil Informática',
      kind: 'tecnologia',
      // Daytime plan published at unab.cl/carreras/mallas/ing_civil_informatica.pdf, same on every UNAB campus.
      semesters: [
        ['Introducción a la Programación', 'Introducción a la Ingeniería', 'Introducción a las Matemáticas', 'Física General'],
        ['Base de Datos', 'Cálculo Diferencial', 'Física Experimental', 'Química y Ambiente', 'Habilidades Comunicativas'],
        ['Compliance & Accountability', 'Algoritmos y Estructuras de Datos', 'Cálculo Integral', 'Mecánica', 'Taller de Innovación y Emprendimiento I'],
        ['Sistemas y Ecuaciones Diferenciales Lineales', 'Electricidad y Magnetismo', 'Práctica I', 'Taller de Innovación y Emprendimiento II', 'Inglés I'],
        ['Métodos Cuantitativos', 'Paradigmas de Programación', 'Fundamentos de Computación de Alto Desempeño', 'Análisis y Diseño de Algoritmos', 'Inglés II'],
        ['Minería de Datos', 'Desarrollo Web y Móvil', 'Infraestructura TI', 'Fundamentos de Inteligencia Artificial', 'Inglés III'],
        ['Ingeniería de Software I', 'Aprendizaje de Máquina', 'Optimización', 'Taller de Innovación y Emprendimiento III', 'Inglés IV'],
        ['Gestión de la Transformación Digital', 'Ingeniería de Software II', 'Ciberseguridad', 'Tópicos de Especialidad I', 'Seminario de Licenciatura en Ingeniería', 'Responsabilidad Social'],
        ['Portafolio de Proyectos', 'Administración Financiera de Proyectos I+D+i', 'Ciencia de Datos', 'Tópicos de Especialidad II', 'Tópicos de Especialidad III'],
        ['Proyecto de Título', 'Taller de Transferencia Tecnológica', 'Práctica II'],
      ],
    },
    {
      id: 'civil-electronica-ucsc',
      name: 'Ingeniería Civil Electrónica',
      kind: 'tecnologia',
      // New UCSC degree, admission 2027: the malla image on admision.ucsc.cl (the page's text list repeats semester I as II).
      // Courses that repeat get a number, since a career holds one subject per name; Integración del Saber is in II, IV and VI.
      semesters: [
        ['Introducción a la Ingeniería Electrónica', 'Cálculo I', 'Álgebra', 'Programación Básica de Dispositivos Electrónicos', 'Comunicación en Español'],
        ['Fundamentos de Mecánica', 'Cálculo II', 'Álgebra Lineal', 'Fundamentos Filosóficos', 'Integración del Saber I'],
        ['Química', 'Cálculo en Varias Variables', 'Programación en Lenguajes de Alto Nivel', 'Electromagnetismo', 'Estadística Descriptiva e Inferencial'],
        ['Laboratorio de Instrumentación de Electrónica', 'Ecuaciones Diferenciales', 'Circuitos DC', 'Optimización', 'Comunicación en Inglés', 'Integración del Saber II'],
        ['Electrónica y Semiconductores', 'Modelación y Análisis de Sistemas', 'Circuitos AC', 'Redes de Datos Industriales', 'Fundamentos Teológicos'],
        ['Electrónica Digital', 'Control Automático', 'Economía y Desarrollo Sostenible', 'Laboratorio de Electrónica', 'Gestión y Estrategia Empresarial', 'Integración del Saber III'],
        ['Electrónica de Potencia en Energía Renovable', 'Máquinas y Accionamientos Eléctricos', 'Procesamiento de Señales e Imágenes', 'Formulación y Evaluación de Proyectos e Ingeniería Económica', 'Ingeniería de Datos'],
        ['Herramientas de Aprendizaje Automático', 'Taller de Innovación', 'Fundamentos de Telecomunicaciones', 'Laboratorio de Control Industrial', 'Proyectos y Normativa Electrónica', 'Práctica Profesional'],
        ['Visión Artificial', 'Tópicos Avanzados de Telecomunicaciones', 'Ingeniería Ambiental', 'Laboratorio de Telecomunicaciones', 'Computación en la Nube', 'Optativo de Profundización I'],
        ['Anteproyecto de Habilitación Profesional', 'Emprendimiento Tecnológico', 'Laboratorio de Robótica', 'Optativo de Profundización II', 'Optativo de Profundización III', 'Ética Profesional'],
        ['Habilitación Profesional'],
      ],
    },
  ];
  root.PLANES = PLANES;
  if (typeof module !== 'undefined') module.exports = PLANES;
})(typeof window !== 'undefined' ? window : globalThis);
