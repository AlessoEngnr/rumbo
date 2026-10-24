-- =====================================================================
-- Rumbo · Migración 0003 · Fichas de las 8 familias (HU06)
--
-- Completa que_se_hace, cursos_tipicos, donde_se_trabaja y enlace_ponte
-- en familia_carrera (creada en 0001_inicial.sql). Solo hace UPDATE, por
-- lo que se puede volver a ejecutar si se corrigen los textos.
-- Cómo usarla: Supabase > SQL Editor > New query > pegar todo > Run.
-- =====================================================================

begin;

-- ing · Ingeniería y tecnología
update familia_carrera set
  que_se_hace      = 'Diseñar, construir y mejorar sistemas, máquinas, obras y tecnología. Se usan la matemática y la ciencia para resolver problemas reales. Por ejemplo: programas y apps, puentes y edificios, o procesos de una fábrica.',
  cursos_tipicos   = 'Matemática, física, química, programación, dibujo técnico y estadística. Después vienen cursos propios de cada ingeniería, como estructuras, circuitos o bases de datos.',
  donde_se_trabaja = 'Empresas de tecnología, constructoras, industrias, minería, consultoras y entidades del Estado. También se puede crear una empresa propia.',
  enlace_ponte     = 'https://ponteencarrera.minedu.gob.pe/pec-portal-web/inicio/donde-estudiar'
where id = 'ing';

-- sal · Ciencias de la salud
update familia_carrera set
  que_se_hace      = 'Cuidar la salud de las personas: prevenir enfermedades, atender pacientes y ayudar a su recuperación. También incluye la salud de los animales, la nutrición y el deporte. Se necesita responsabilidad y buen trato con la gente.',
  cursos_tipicos   = 'Biología, química, anatomía, fisiología, microbiología y farmacología. Durante la carrera se hacen prácticas en laboratorios y centros de salud.',
  donde_se_trabaja = 'Hospitales, clínicas, postas y centros de salud, laboratorios, farmacias, clínicas veterinarias y centros deportivos. También se puede atender en un consultorio propio.',
  enlace_ponte     = 'https://ponteencarrera.minedu.gob.pe/pec-portal-web/inicio/donde-estudiar'
where id = 'sal';

-- neg · Negocios y economía
update familia_carrera set
  que_se_hace      = 'Organizar, administrar y hacer crecer empresas y negocios. Se maneja el dinero, las ventas, los clientes y los equipos de trabajo. También se analiza cómo funciona la economía.',
  cursos_tipicos   = 'Matemática, contabilidad, economía, estadística, marketing, finanzas y administración. Muchas carreras incluyen cursos de emprendimiento.',
  donde_se_trabaja = 'Empresas privadas, bancos, estudios contables, entidades del Estado, empresas de turismo y de comercio exterior. También se puede iniciar un negocio propio.',
  enlace_ponte     = 'https://ponteencarrera.minedu.gob.pe/pec-portal-web/inicio/donde-estudiar'
where id = 'neg';

-- der · Derecho y ciencias políticas
update familia_carrera set
  que_se_hace      = 'Conocer las leyes y usarlas para defender derechos, resolver conflictos y buscar justicia. También se estudia cómo funciona el Estado y cómo se toman las decisiones públicas. Se lee, se habla y se argumenta mucho.',
  cursos_tipicos   = 'Introducción al derecho, derecho civil, penal y constitucional, redacción jurídica, ciencia política y argumentación. Se hacen prácticas en juzgados o estudios de abogados.',
  donde_se_trabaja = 'Poder Judicial, Ministerio Público, estudios de abogados, empresas, municipalidades y ministerios. También en ONG y partidos políticos, o como abogado independiente.',
  enlace_ponte     = 'https://ponteencarrera.minedu.gob.pe/pec-portal-web/inicio/donde-estudiar'
where id = 'der';

-- edu · Educación
update familia_carrera set
  que_se_hace      = 'Enseñar y acompañar a niños, adolescentes o personas con necesidades especiales en su aprendizaje. Se preparan clases, se motiva a los estudiantes y se les ayuda a crecer. Se puede elegir un nivel (inicial, primaria o secundaria) o una especialidad.',
  cursos_tipicos   = 'Pedagogía, psicología del aprendizaje, didáctica, comunicación y cursos de la especialidad elegida, como matemática o literatura. Se hacen prácticas en colegios durante la carrera.',
  donde_se_trabaja = 'Colegios públicos y privados, academias, institutos y centros para niños con necesidades especiales. También en el Estado y en ONG dedicadas a la educación.',
  enlace_ponte     = 'https://ponteencarrera.minedu.gob.pe/pec-portal-web/inicio/donde-estudiar'
where id = 'edu';

-- art · Arte, arquitectura y diseño
update familia_carrera set
  que_se_hace      = 'Crear y diseñar espacios, objetos e imágenes combinando creatividad y técnica. Las ideas se dibujan, se convierten en planos y maquetas y luego en proyectos reales. Por ejemplo: diseñar un edificio, una casa por dentro o una imagen gráfica.',
  cursos_tipicos   = 'Dibujo, taller de diseño, geometría, historia del arte y de la arquitectura, programas de diseño y construcción. Se aprende haciendo proyectos y maquetas.',
  donde_se_trabaja = 'Estudios de arquitectura y diseño, constructoras, inmobiliarias, agencias de publicidad, municipalidades y empresas. También se puede trabajar de forma independiente.',
  enlace_ponte     = 'https://ponteencarrera.minedu.gob.pe/pec-portal-web/inicio/donde-estudiar'
where id = 'art';

-- soc · Ciencias sociales y humanidades
update familia_carrera set
  que_se_hace      = 'Entender a las personas y a la sociedad: cómo piensan, se comunican y viven. Se investiga, se escribe y se ayuda a otros; por ejemplo, con apoyo psicológico, informando al público o estudiando la historia y las culturas.',
  cursos_tipicos   = 'Psicología general, sociología, comunicación, historia, redacción, investigación y estadística. Los cursos cambian según la carrera.',
  donde_se_trabaja = 'Colegios, consultorios, medios de comunicación, agencias de publicidad, ONG, municipalidades, museos y centros de investigación. También en empresas, en áreas como recursos humanos o comunicación.',
  enlace_ponte     = 'https://ponteencarrera.minedu.gob.pe/pec-portal-web/inicio/donde-estudiar'
where id = 'soc';

-- nat · Ciencias naturales y exactas
update familia_carrera set
  que_se_hace      = 'Estudiar cómo funcionan la naturaleza, la vida y los números, y usar ese conocimiento para descubrir cosas nuevas. Se investiga, se hacen experimentos en laboratorio y se analizan datos.',
  cursos_tipicos   = 'Matemática, física, química, biología, estadística y trabajo en laboratorio. Más adelante hay cursos de investigación y de análisis de datos.',
  donde_se_trabaja = 'Laboratorios, universidades y centros de investigación, empresas pesqueras, agrícolas y mineras, y entidades del Estado. También en consultoras que analizan datos.',
  enlace_ponte     = 'https://ponteencarrera.minedu.gob.pe/pec-portal-web/inicio/donde-estudiar'
where id = 'nat';

commit;

-- Comprobación: debe devolver 8 filas con los tres campos en 'true'.
select id, nombre,
       que_se_hace is not null as tiene_que_se_hace,
       cursos_tipicos is not null as tiene_cursos,
       donde_se_trabaja is not null as tiene_donde,
       enlace_ponte
from familia_carrera order by orden;
