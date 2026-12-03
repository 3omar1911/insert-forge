import { Icon } from './Icons';

const FAQS = [
  {
    question: 'How do I generate dummy data for testing?',
    answer:
      'Paste your CREATE TABLE statements into InsertForge, choose PostgreSQL, MySQL, or SQLite, set the number of rows you need, and generate copy-ready INSERT statements. You can copy the SQL or download it as a .sql file.',
  },
  {
    question: 'Does InsertForge preserve primary and foreign keys?',
    answer:
      'Yes. It parses primary keys, unique constraints, and foreign keys, inserts parent tables first, and reuses real parent IDs in child rows. Composite and self-referencing relationships are supported.',
  },
  {
    question: 'Which databases are supported?',
    answer:
      'InsertForge generates SQL for PostgreSQL, MySQL, and SQLite, including dialect-specific quoting, booleans, timestamps, JSON, enums, and auto-increment behavior.',
  },
  {
    question: 'Is my schema uploaded to a server?',
    answer:
      'No. Parsing and data generation happen entirely in your browser. Your schema and generated data never leave your device.',
  },
];

export function SeoContent() {
  return (
    <section className="seo-content" id="about" aria-labelledby="about-title">
      <div className="seo-intro">
        <span className="step-kicker">About InsertForge</span>
        <h2 id="about-title">A free SQL dummy data generator for testing</h2>
        <p>
          InsertForge turns a <code>CREATE TABLE</code> schema into realistic dummy data you can
          use for local development, staging databases, integration tests, demos, and QA. It reads
          primary keys, unique constraints, and foreign keys so every generated row stays
          consistent.
        </p>
        <p>
          Generate test data for PostgreSQL, MySQL, and SQLite in seconds — no signup, no upload,
          and no manual ID bookkeeping.
        </p>
      </div>

      <div className="seo-grid">
        <article className="seo-card">
          <Icon name="link" size={18} />
          <h3>Foreign-key aware</h3>
          <p>
            Parent rows are generated first, and child rows reference real IDs — including
            composite keys.
          </p>
        </article>
        <article className="seo-card">
          <Icon name="database" size={18} />
          <h3>3 SQL dialects</h3>
          <p>
            Switch between PostgreSQL, MySQL, and SQLite with correct quoting, types, and INSERT
            syntax.
          </p>
        </article>
        <article className="seo-card">
          <Icon name="shield" size={18} />
          <h3>Private by design</h3>
          <p>
            Everything runs in your browser. Your schema and generated data never leave your
            device.
          </p>
        </article>
      </div>

      <div className="seo-faq">
        <h2>Dummy data generator FAQ</h2>
        {FAQS.map((faq) => (
          <details key={faq.question}>
            <summary>{faq.question}</summary>
            <p>{faq.answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
