// Hand-authored, checked-in quiz bank. 2-3 multiple-choice questions per non-reference bite.
// answerIndex is the 0-based index of the correct option.
import type { QuizQuestion } from './types';

export const QUIZZES: QuizQuestion[] = [
  // ===== System Design: The Delivery Framework =====
  {
    biteId: 'system-design:delivery',
    question: 'What is the correct order of the system design delivery framework?',
    options: [
      'Requirements → Core entities → API → High-level design → Deep dives',
      'Requirements → API → Core entities → Deep dives → High-level design',
      'Core entities → Requirements → High-level design → API → Deep dives',
      'Requirements → High-level design → Core entities → API → Deep dives',
    ],
    answerIndex: 0,
    explanation: 'Start by nailing requirements, then core entities, then the API, then a high-level design, and finally targeted deep dives.',
  },
  {
    biteId: 'system-design:delivery',
    question: 'Non-functional requirements should always be…',
    options: ['Quantified with numbers', 'Left vague to stay flexible', 'Deferred until the deep dives', 'Identical for every system'],
    answerIndex: 0,
    explanation: 'Non-functional requirements ("the system should be…") only score points when you quantify them.',
  },

  // ===== System Design: Numbers to Know =====
  {
    biteId: 'system-design:numbers',
    question: 'Roughly how long does a round trip within the same datacenter take?',
    options: ['~0.5 ms', '~150 ms', '~1 second', '~10 microseconds'],
    answerIndex: 0,
    explanation: 'Intra-datacenter round trips are sub-millisecond (~0.5 ms); cross-continent is ~150 ms.',
  },
  {
    biteId: 'system-design:numbers',
    question: 'Reading sequentially from an SSD vs. memory is approximately…',
    options: ['Orders of magnitude slower', 'Roughly the same speed', 'Only slightly slower, ~2x', 'Faster, since it is persistent'],
    answerIndex: 0,
    explanation: 'Memory is dramatically faster than SSD, which is far faster than disk — the latency ladder spans orders of magnitude.',
  },

  // ===== System Design: Networking Essentials =====
  {
    biteId: 'system-design:networking',
    question: 'Which real-time transport is best when the server must push updates but the client rarely sends data?',
    options: ['Long polling requests', 'Bidirectional WebSockets', 'Server-Sent Events (SSE)', 'Plain HTTP GET calls'],
    answerIndex: 2,
    explanation: 'SSE is a one-way server→client stream — ideal for feeds/notifications. WebSockets are for bidirectional.',
  },
  {
    biteId: 'system-design:networking',
    question: 'Which HTTP verb is NOT idempotent?',
    options: ['GET', 'PUT', 'DELETE', 'POST'],
    answerIndex: 3,
    explanation: 'POST is not idempotent — repeating it can create duplicates. GET/PUT/DELETE are idempotent.',
  },

  // ===== System Design: API Design =====
  {
    biteId: 'system-design:api-design',
    question: 'How should you paginate a large list endpoint at scale?',
    options: ['Offset/limit on huge tables', 'Return everything at once', 'Random sampling of rows', 'Cursor-based pagination'],
    answerIndex: 3,
    explanation: 'Cursor (keyset) pagination is stable and efficient at scale; deep offset pagination gets slow.',
  },
  {
    biteId: 'system-design:api-design',
    question: 'To make a create endpoint safe to retry, you should…',
    options: ['Switch it to a GET request', 'Accept an idempotency key', 'Disable client retries', 'Return 500 on duplicates'],
    answerIndex: 1,
    explanation: 'An idempotency key lets the server dedupe retried create requests.',
  },

  // ===== System Design: Data Modeling =====
  {
    biteId: 'system-design:data-modeling',
    question: 'When is NoSQL (denormalized) generally the better honest choice?',
    options: ['Multi-row ACID transactions and complex joins', 'Known key-based access patterns at scale', 'Always, since SQL cannot scale', 'Only for small, single-node datasets'],
    answerIndex: 1,
    explanation: 'NoSQL shines for known access patterns and horizontal scale; SQL wins for relations, joins, and transactions.',
  },
  {
    biteId: 'system-design:data-modeling',
    question: 'Denormalization primarily trades…',
    options: ['Faster reads for harder writes', 'Faster writes for slower reads', 'Less storage for weaker consistency', 'Nothing — it is strictly better'],
    answerIndex: 0,
    explanation: 'Denormalization speeds reads but duplicates data, making writes and consistency harder.',
  },

  // ===== System Design: Caching =====
  {
    biteId: 'system-design:caching',
    question: 'A "cache stampede" (thundering herd) happens when…',
    options: ['The cache grows larger than memory', 'Every key is configured to never expire', 'Many requests miss one hot key at once', 'Writes go through the cache first'],
    answerIndex: 2,
    explanation: 'On a popular key expiring, many concurrent misses stampede the database. Fix with locks/single-flight or staggered TTLs.',
  },
  {
    biteId: 'system-design:caching',
    question: 'Which strategy writes to the cache and DB together to keep them consistent on writes?',
    options: ['Cache-aside (lazy)', 'Write-through', 'No caching', 'Read replica'],
    answerIndex: 1,
    explanation: 'Write-through updates cache and DB on each write; cache-aside populates lazily on read misses.',
  },
  {
    biteId: 'system-design:caching',
    question: 'A good defense against a hot key overwhelming one cache node is…',
    options: ['Give the key an infinite TTL', 'Disable the cache for that key', 'Shorten the key’s TTL to seconds', 'Replicate the hot key across nodes'],
    answerIndex: 3,
    explanation: 'Hot keys are mitigated by replicating them across nodes or adding a local in-process tier.',
  },

  // ===== System Design: Sharding & Partitioning =====
  {
    biteId: 'system-design:sharding',
    question: 'What distinguishes sharding from replication?',
    options: ['Sharding splits data; replication copies it', 'Replication splits data; sharding copies it', 'They are two names for the same thing', 'Sharding is only used for caches'],
    answerIndex: 0,
    explanation: 'Sharding = horizontal partition of different data; replication = copies of the same data for HA/read scaling.',
  },
  {
    biteId: 'system-design:sharding',
    question: 'Choosing a bad shard key most directly causes…',
    options: ['Better data compression', 'Stronger read consistency', 'Lower overall storage cost', 'Hot shards / uneven load'],
    answerIndex: 3,
    explanation: 'A skewed shard key concentrates traffic on one shard (a hot shard). Pick a high-cardinality, evenly-distributed key.',
  },

  // ===== System Design: Consistent Hashing =====
  {
    biteId: 'system-design:consistent-hashing',
    question: 'Why does plain modulo hashing (hash % N) fail when scaling nodes?',
    options: ['Hashing is too slow at scale', 'It cannot hash variable-length string keys', 'Changing N remaps almost every key', 'It requires a central coordinator'],
    answerIndex: 2,
    explanation: 'Changing N reshuffles nearly every key. Consistent hashing only moves a small fraction of keys.',
  },
  {
    biteId: 'system-design:consistent-hashing',
    question: 'Virtual nodes (vnodes) in consistent hashing exist to…',
    options: ['Encrypt keys before placement', 'Replace the need for replication', 'Shrink the size of the hash space', 'Balance load across physical nodes'],
    answerIndex: 3,
    explanation: 'Vnodes give each physical node many points on the ring, balancing load and easing rebalancing.',
  },

  // ===== System Design: CAP Theorem =====
  {
    biteId: 'system-design:cap',
    question: 'The correct framing of CAP is: during a network partition you must choose between…',
    options: ['Cost and raw performance', 'Latency and durability', 'Consistency and availability', 'Durability and partition tolerance'],
    answerIndex: 2,
    explanation: 'CAP is about partition behavior: when a partition occurs, you trade consistency vs. availability.',
  },
  {
    biteId: 'system-design:cap',
    question: 'A banking ledger should typically favor…',
    options: ['Availability (AP)', 'Eventual consistency', 'Consistency (CP)', 'Neither C nor A'],
    answerIndex: 2,
    explanation: 'Money movement needs strong consistency (CP); showing a stale balance is worse than a brief unavailability.',
  },

  // ===== System Design: Database Indexing =====
  {
    biteId: 'system-design:indexing',
    question: 'For a composite index on (a, b, c), which query can it NOT help directly?',
    options: ['WHERE a = ?', 'WHERE b = ?', 'WHERE a = ? AND b = ?', 'WHERE a = ? AND b = ? AND c = ?'],
    answerIndex: 1,
    explanation: 'Composite indexes follow a left-to-right prefix rule; you cannot skip the leading column.',
  },
  {
    biteId: 'system-design:indexing',
    question: 'Which index structure is best for full-text / fuzzy search?',
    options: ['Clustered B-tree', 'Hash index', 'Inverted index', 'Bitmap index'],
    answerIndex: 2,
    explanation: 'Inverted indexes map terms → documents, powering full-text search (e.g. Elasticsearch).',
  },

  // ===== System Design: Real-time Updates =====
  {
    biteId: 'system-design:p-realtime',
    question: 'In real-time systems, "fanout" refers to…',
    options: ['Splitting one table across shards', 'Delivering one event to many users', 'Compressing messages before sending', 'Merging many events into one batch'],
    answerIndex: 1,
    explanation: 'Fanout is the hard part: propagating a single update to potentially millions of connected clients.',
  },
  {
    biteId: 'system-design:p-realtime',
    question: 'For a celebrity with millions of followers, which fanout approach avoids write amplification?',
    options: ['Fanout-on-write (push to followers)', 'Fanout-on-read (pull at read time)', 'Pushing to followers in batches', 'Replicating the post to every inbox'],
    answerIndex: 1,
    explanation: 'Fanout-on-write explodes for huge fan-out; a hybrid/pull model is used for celebrity accounts.',
  },

  // ===== System Design: Dealing with Contention =====
  {
    biteId: 'system-design:p-contention',
    question: 'Ordered from weakest to strongest, which contention tool is the strongest guarantee?',
    options: ['Distributed lock', 'Optimistic concurrency', 'Atomic row update', 'Idempotency key'],
    answerIndex: 0,
    explanation: 'Distributed locks / serializable transactions are the strongest (and costliest) tools in the contention toolbox.',
  },
  {
    biteId: 'system-design:p-contention',
    question: 'Optimistic concurrency control works best when…',
    options: ['Conflicts are frequent', 'Conflicts are rare', 'You cannot retry', 'There is only one writer'],
    answerIndex: 1,
    explanation: 'OCC (version check + retry) is cheap when conflicts are rare; under high contention, pessimistic locking may win.',
  },

  // ===== System Design: Multi-step Processes (Sagas) =====
  {
    biteId: 'system-design:p-multistep',
    question: 'A saga handles a failed step in a multi-service workflow by…',
    options: ['Rolling back with a distributed 2PC', 'Running compensating undo actions', 'Retrying the failed step forever', 'Restarting all participating services'],
    answerIndex: 1,
    explanation: 'Sagas replace distributed transactions with compensating (undo) actions per completed step.',
  },
  {
    biteId: 'system-design:p-multistep',
    question: 'Durable execution engines (e.g. Temporal) primarily give you…',
    options: ['Resumable workflows that survive crashes', 'Cheaper long-term blob storage', 'Lower network latency between all services', 'Automatic sharding of your database'],
    answerIndex: 0,
    explanation: 'Durable execution persists workflow state so long-running processes survive crashes and resume where they left off.',
  },

  // ===== System Design: Scaling Reads =====
  {
    biteId: 'system-design:p-reads',
    question: 'The first, cheapest lever to scale reads is usually…',
    options: ['Sharding writes', 'Caching + read replicas', 'Rewriting in another language', 'Adding a message queue'],
    answerIndex: 1,
    explanation: 'Read scaling ladder: cache aggressively, then add read replicas, before more invasive changes.',
  },
  {
    biteId: 'system-design:p-reads',
    question: 'A downside of read replicas is…',
    options: ['They increase write throughput', 'Replication lag causes stale reads', 'They block writes on the primary', 'They only work with NoSQL stores'],
    answerIndex: 1,
    explanation: 'Async replicas lag, so reads can be slightly stale — fine for many read paths, not for read-after-write.',
  },

  // ===== System Design: Scaling Writes =====
  {
    biteId: 'system-design:p-writes',
    question: 'Which technique most directly scales write throughput?',
    options: ['Adding read replicas', 'A bigger cache tier', 'Sharding the writes', 'Putting a CDN in front'],
    answerIndex: 2,
    explanation: 'Writes scale by partitioning them across shards; replicas and caches mainly help reads.',
  },
  {
    biteId: 'system-design:p-writes',
    question: 'Buffering bursty writes through a queue (e.g. Kafka) primarily provides…',
    options: ['Stronger write consistency', 'Smoothing out write spikes', 'Lower total storage usage', 'Automatic secondary indexing'],
    answerIndex: 1,
    explanation: 'A log/queue absorbs write spikes and lets consumers process at a sustainable rate.',
  },

  // ===== System Design: Handling Large Blobs =====
  {
    biteId: 'system-design:p-blobs',
    question: 'The standard way to upload large files without routing them through your API servers is…',
    options: ['Base64-encoded in a JSON body', 'Storing them as rows in SQL', 'Pre-signed URLs to object storage', 'Streaming them through a gateway'],
    answerIndex: 2,
    explanation: 'Issue a pre-signed URL and let the client upload directly to blob storage (S3/GCS), then store the reference.',
  },
  {
    biteId: 'system-design:p-blobs',
    question: 'Large media is typically served to users via…',
    options: ['Your application servers, directly', 'Blob columns in the database', 'A CDN in front of object storage', 'A pub/sub message queue'],
    answerIndex: 2,
    explanation: 'A CDN caches blobs at the edge for fast, cheap delivery close to users.',
  },

  // ===== System Design: Managing Long-Running Tasks =====
  {
    biteId: 'system-design:p-longtasks',
    question: 'The standard shape for long-running work triggered by an API is…',
    options: ['Hold the request open until done', 'Run it inside a database trigger', 'Enqueue a job and return immediately', 'Reject requests that take too long'],
    answerIndex: 2,
    explanation: 'Accept → enqueue → async worker → status/notify. Never hold the HTTP request open for minutes.',
  },
  {
    biteId: 'system-design:p-longtasks',
    question: 'How should a client learn a background job finished?',
    options: ['Keep the original request open', 'Re-submit the job until it succeeds', 'Wait a fixed delay and assume done', 'Poll a status endpoint or get a push'],
    answerIndex: 3,
    explanation: 'Expose job status via polling or push (webhook/SSE/WebSocket) once the worker completes.',
  },

  // ===== System Design: Redis =====
  {
    biteId: 'system-design:dd-redis',
    question: 'Which is NOT a typical use of Redis?',
    options: ['Caching hot query results', 'Relational store with joins', 'Rate limiting per user', 'Leaderboards with sorted sets'],
    answerIndex: 1,
    explanation: 'Redis is an in-memory store for caching, rate limiting, queues, pub/sub, and leaderboards — not a relational system of record.',
  },
  {
    biteId: 'system-design:dd-redis',
    question: 'A Redis sorted set (ZSET) is the natural fit for…',
    options: ['Full-text search queries', 'Storing large binary blobs', 'ACID transactions across tables', 'Leaderboards / ranked data'],
    answerIndex: 3,
    explanation: 'ZSETs keep members ordered by score — perfect for leaderboards and top-N queries.',
  },

  // ===== System Design: Kafka =====
  {
    biteId: 'system-design:dd-kafka',
    question: 'Kafka guarantees message ordering…',
    options: ['Globally across the topic', 'Within a partition', 'Never', 'Only with one consumer'],
    answerIndex: 1,
    explanation: 'Ordering is per-partition. Use a partition key to keep related events ordered together.',
  },
  {
    biteId: 'system-design:dd-kafka',
    question: 'Consumers in Kafka track their position using…',
    options: ['A lock', 'An offset', 'A timestamp only', 'The producer'],
    answerIndex: 1,
    explanation: 'Each consumer group commits offsets, so it can resume and replay from a known point in the log.',
  },

  // ===== System Design: PostgreSQL =====
  {
    biteId: 'system-design:dd-postgres',
    question: 'Why does PostgreSQL "win interviews" as a default choice?',
    options: ['It is the fastest NoSQL database', 'It scales writes horizontally out of the box', 'ACID plus JSONB, full-text, and extensions', 'It needs no schema or migrations'],
    answerIndex: 2,
    explanation: 'Postgres gives strong ACID guarantees plus JSONB, full-text, GIS, and extensions — a versatile default.',
  },
  {
    biteId: 'system-design:dd-postgres',
    question: 'Which concurrency-control mechanism can you cite for Postgres?',
    options: ['Multi-version concurrency control', 'Global table lock on each query', 'Single-threaded query execution', 'Last-write-wins timestamps'],
    answerIndex: 0,
    explanation: 'Postgres uses MVCC so readers don’t block writers and vice versa.',
  },

  // ===== System Design: Cassandra =====
  {
    biteId: 'system-design:dd-cassandra',
    question: 'Cassandra is the right call when you need…',
    options: ['Massive write throughput with known queries', 'Complex ad-hoc joins and multi-row transactions', 'A small database on a single node', 'Strong global consistency by default'],
    answerIndex: 0,
    explanation: 'Cassandra is a wide-column, write-optimized, horizontally scalable store — but you must model around your queries.',
  },
  {
    biteId: 'system-design:dd-cassandra',
    question: 'The key modeling skill in Cassandra is…',
    options: ['Fully normalizing to avoid duplication', 'Avoiding partition keys entirely', 'Designing one table per query pattern', 'Relying on foreign keys and joins'],
    answerIndex: 2,
    explanation: 'You design tables around the exact queries you’ll run; there are no joins to fall back on.',
  },

  // ===== System Design: DynamoDB =====
  {
    biteId: 'system-design:dd-dynamodb',
    question: 'DynamoDB data modeling revolves around…',
    options: ['Joins and materialized views', 'Full-text indexes on attributes', 'Stored procedures and triggers', 'Partition key + sort key design'],
    answerIndex: 3,
    explanation: 'You model around keys (PK/SK) and often single-table designs to satisfy access patterns.',
  },
  {
    biteId: 'system-design:dd-dynamodb',
    question: 'A DynamoDB partition that receives disproportionate traffic is a…',
    options: ['Cold key', 'Hot partition', 'Read replica', 'Secondary index'],
    answerIndex: 1,
    explanation: 'Uneven key distribution creates hot partitions; choose high-cardinality keys and consider write sharding.',
  },

  // ===== System Design: Elasticsearch =====
  {
    biteId: 'system-design:dd-elasticsearch',
    question: 'Elasticsearch is built on which core data structure?',
    options: ['Clustered B-tree', 'Skip list', 'Bloom filter', 'Inverted index'],
    answerIndex: 3,
    explanation: 'Elasticsearch uses inverted indexes for fast full-text search and relevance scoring.',
  },
  {
    biteId: 'system-design:dd-elasticsearch',
    question: 'Elasticsearch is usually treated as…',
    options: ['The primary system of record for writes', 'A search index fed by the primary DB', 'A write-through cache for the database', 'A durable queue between services'],
    answerIndex: 1,
    explanation: 'You typically keep the source of truth elsewhere and sync into Elasticsearch for search.',
  },

  // ===== System Design: Flink (Stream Processing) =====
  {
    biteId: 'system-design:dd-flink',
    question: 'Flink is designed primarily for…',
    options: ['Batch-only nightly reports', 'Storing large blobs durably', 'Stateful stream processing', 'Relational joins on disk'],
    answerIndex: 2,
    explanation: 'Flink does low-latency, stateful stream processing (windows, aggregations, event-time handling).',
  },

  // ===== System Design: ZooKeeper / etcd =====
  {
    biteId: 'system-design:dd-zookeeper',
    question: 'ZooKeeper / etcd are used for…',
    options: ['Coordination and leader election', 'Bulk analytics over large datasets', 'Full-text search over documents', 'Low-latency video streaming'],
    answerIndex: 0,
    explanation: 'They provide consistent coordination primitives (locks, leader election, config) using consensus.',
  },

  // ===== System Design: API Gateway =====
  {
    biteId: 'system-design:dd-apigw',
    question: 'Which is a core responsibility of an API gateway?',
    options: ['Running the primary database', 'Auth, rate limiting, and routing', 'Training and serving ML models', 'Server-side rendering of the UI'],
    answerIndex: 1,
    explanation: 'A gateway centralizes cross-cutting concerns: authentication, rate limiting, routing, and sometimes aggregation.',
  },

  // ===== System Design: Proximity / Geospatial Search =====
  {
    biteId: 'system-design:dd-proximity',
    question: 'Encoding 2-D coordinates into a sortable 1-D key (e.g. geohash) lets you…',
    options: ['Skip indexing location data entirely', 'Compute exact distances for free', 'Avoid sharding the location data', 'Use a range index for nearby lookups'],
    answerIndex: 3,
    explanation: 'Geohash/S2 turn 2-D into a 1-D sortable key so a plain B-tree/range index can answer proximity queries.',
  },
  {
    biteId: 'system-design:dd-proximity',
    question: 'Which family is best when data is geometric shapes/regions rather than points?',
    options: ['Encoded keys such as geohash prefixes', 'Hash indexes on coordinates', 'Inverted indexes on regions', 'Spatial trees (R-tree/quadtree)'],
    answerIndex: 3,
    explanation: 'Spatial trees (R-tree, quadtree, k-d tree) handle geometric shapes and range/nearest queries well.',
  },

  // ===== System Design: Time-Series Databases =====
  {
    biteId: 'system-design:dd-timeseries',
    question: 'What makes time-series databases special?',
    options: ['Rich joins across many related tables', 'Strict schemas with multi-row transactions', 'In-memory storage with no persistence', 'Time-ordered appends, rollups, and retention'],
    answerIndex: 3,
    explanation: 'TSDBs optimize for high-volume append writes ordered by time, with rollups, retention, and time-range queries.',
  },

  // ===== System Design: Vector Databases & Semantic Search =====
  {
    biteId: 'system-design:dd-vectordb',
    question: 'A vector database enables search by…',
    options: ['Nearest-neighbor similarity on embeddings', 'Exact keyword matching with BM25', 'Relational joins across tables', 'Regular expression matching over raw text'],
    answerIndex: 0,
    explanation: 'Vector DBs store embeddings and find nearest neighbors, enabling semantic/meaning-based search.',
  },
  {
    biteId: 'system-design:dd-vectordb',
    question: 'Which is a common ANN index type to know?',
    options: ['B-tree', 'HNSW', 'LSM-tree', 'Bitmap'],
    answerIndex: 1,
    explanation: 'HNSW (graph-based) and IVF (inverted-file/clustering) are the two ANN index families to cite.',
  },

  // ===== System Design: Big Data / Batch Processing =====
  {
    biteId: 'system-design:dd-bigdata',
    question: 'The classic building block for distributed batch processing is…',
    options: ['MapReduce / Spark', 'A cron job on one server', 'A read-through cache', 'A CDN in front of storage'],
    answerIndex: 0,
    explanation: 'MapReduce and its successor Spark split huge datasets across a cluster for parallel batch computation.',
  },

  // ===== System Design: Change Data Capture (CDC) =====
  {
    biteId: 'system-design:dd-cdc',
    question: 'Change Data Capture works by…',
    options: ['Polling every table for changes each second', 'Tailing the write-ahead log for changes', 'Taking full backups every hour', 'Adding triggers that block writes'],
    answerIndex: 1,
    explanation: 'CDC reads the DB’s replication/WAL log and emits change events (e.g. to Kafka) without heavy polling.',
  },
  {
    biteId: 'system-design:dd-cdc',
    question: 'A common use of CDC is…',
    options: ['Rendering HTML pages on the server', 'Syncing a search index with the DB', 'Encrypting data at rest on disk', 'Load balancing incoming HTTP requests'],
    answerIndex: 1,
    explanation: 'CDC syncs derived stores (search, cache, data warehouse) with the source of truth in near real time.',
  },

  // ===== AI Engineering: LLM Foundations =====
  {
    biteId: 'ai-engineering:foundations',
    question: 'What is a token?',
    options: ['A sub-word unit of text', 'Always one full word', 'A single byte of input', 'An API authentication key'],
    answerIndex: 0,
    explanation: 'Tokens are sub-word units (~4 chars). They drive cost, context limits, and latency.',
  },
  {
    biteId: 'ai-engineering:foundations',
    question: 'What does the temperature parameter control?',
    options: ['Number of model parameters', 'Maximum context window length', 'Randomness of token sampling', 'Price charged per token'],
    answerIndex: 2,
    explanation: 'Low temperature = focused/deterministic (extraction, code); high = diverse/creative.',
  },
  {
    biteId: 'ai-engineering:foundations',
    question: '"Lost in the middle" means…',
    options: ['Streaming drops tokens mid-response', 'The API times out on long prompts', 'Middle layers of the network are pruned away', 'Mid-prompt content gets less attention'],
    answerIndex: 3,
    explanation: 'Put critical instructions/context at the edges of the prompt and retrieve only what’s relevant.',
  },

  // ===== AI Engineering: Prompting & Structured Output =====
  {
    biteId: 'ai-engineering:prompting',
    question: 'Chain-of-Thought prompting improves results by…',
    options: ['Lowering temperature to 0', 'Adding few-shot examples with images', 'Asking for step-by-step reasoning', 'Shrinking the context window'],
    answerIndex: 2,
    explanation: 'CoT elicits intermediate reasoning steps, improving accuracy on multi-step problems.',
  },
  {
    biteId: 'ai-engineering:prompting',
    question: 'The single most important production prompting skill is…',
    options: ['Writing ever longer prompts', 'Using a higher temperature', 'Adding emoji for a friendlier tone', 'Schema-validated structured output'],
    answerIndex: 3,
    explanation: 'Structured output + schema validation (e.g. Zod) makes LLM responses machine-usable and reliable.',
  },
  {
    biteId: 'ai-engineering:prompting',
    question: 'ReAct combines…',
    options: ['Retrieval and caching, interleaved', 'Reranking and acting in sequence', 'Reasoning and acting, interleaved', 'Reflection and critique loops'],
    answerIndex: 2,
    explanation: 'ReAct interleaves reasoning with tool actions and observations — the backbone of agents.',
  },

  // ===== AI Engineering: Embeddings & Vector Search =====
  {
    biteId: 'ai-engineering:embeddings',
    question: 'An embedding is…',
    options: ['A vector that encodes meaning', 'A compressed copy of an image', 'A B-tree index over text', 'A reusable prompt template'],
    answerIndex: 0,
    explanation: 'Embeddings turn text/images into vectors so semantically similar items sit close together.',
  },
  {
    biteId: 'ai-engineering:embeddings',
    question: 'Why use cosine similarity over Euclidean distance for text embeddings?',
    options: ['It compares direction, not magnitude', 'It never needs normalized vectors', 'Euclidean only works in 2-D space', 'It weights longer texts higher'],
    answerIndex: 0,
    explanation: 'Cosine compares angle/direction, which encodes meaning; for normalized vectors it equals the dot product.',
  },
  {
    biteId: 'ai-engineering:embeddings',
    question: 'A reasonable starting point for chunking is…',
    options: ['~10–20 tokens with no overlap', 'The whole document as one chunk', '~10,000 tokens per chunk with 50% overlap', '~500–1000 tokens with 10–20% overlap'],
    answerIndex: 3,
    explanation: 'Start around 500–1000 tokens with 10–20% overlap, then tune against a retrieval eval.',
  },

  // ===== AI Engineering: RAG =====
  {
    biteId: 'ai-engineering:rag',
    question: 'RAG stands for and does what, in order?',
    options: ['Rank → Aggregate → Generate', 'Read → Annotate → Generate', 'Retrieve → Anonymize → Grade', 'Retrieve → Augment → Generate'],
    answerIndex: 3,
    explanation: 'Retrieve relevant chunks, Augment the prompt with them, Generate a grounded, cited answer.',
  },
  {
    biteId: 'ai-engineering:rag',
    question: 'Which problem does RAG NOT directly solve?',
    options: ['Frozen training knowledge', 'Answers about private data', 'Weak core reasoning ability', 'Confident hallucination'],
    answerIndex: 2,
    explanation: 'RAG grounds answers in fresh/private sources and reduces hallucination, but it doesn’t upgrade core reasoning.',
  },
  {
    biteId: 'ai-engineering:rag',
    question: 'When should you prefer fine-tuning over RAG?',
    options: ['To teach a consistent style or format', 'To add changing facts with citations', 'To ground answers in private data', 'To skip retraining when data changes'],
    answerIndex: 0,
    explanation: 'RAG is for knowledge; fine-tuning is for behavior/format/style. They’re complementary.',
  },

  // ===== AI Engineering: Advanced RAG Patterns =====
  {
    biteId: 'ai-engineering:advanced-rag',
    question: 'HyDE improves retrieval by…',
    options: ['Hiding the query from the retriever', 'Embedding a fake answer, not the query', 'Doubling the chunk size at query time', 'Replacing embeddings with keyword search'],
    answerIndex: 1,
    explanation: 'A fake answer sits closer to real answers in embedding space than the short question does.',
  },
  {
    biteId: 'ai-engineering:advanced-rag',
    question: 'Hybrid search combines…',
    options: ['Two LLMs voting on one answer', 'RAG plus a fine-tuned model', 'Semantic plus keyword retrieval', 'An in-memory cache plus a CDN'],
    answerIndex: 2,
    explanation: 'Hybrid fuses semantic and keyword retrieval (e.g. via Reciprocal Rank Fusion) to catch meaning and exact terms.',
  },
  {
    biteId: 'ai-engineering:advanced-rag',
    question: 'Reranking typically works by…',
    options: ['Sorting results alphabetically by title', 'Removing near-duplicate chunks only', 'Lowering temperature for the answer', 'Rescoring top hits with a cross-encoder'],
    answerIndex: 3,
    explanation: 'Retrieve wide, then a cross-encoder rescores each query+chunk pair — often the biggest single quality win.',
  },

  // ===== AI Engineering: AI Agents & Tool Calling =====
  {
    biteId: 'ai-engineering:agents',
    question: 'When the model "calls a tool", what actually runs the function?',
    options: ['Your code runs it and returns the result', 'The model runs it inside the LLM API', 'The vector database runs it on retrieval', 'Nothing runs; the model imagines it'],
    answerIndex: 0,
    explanation: 'The model only emits a structured request (name + JSON args); your code executes and returns a tool message.',
  },
  {
    biteId: 'ai-engineering:agents',
    question: 'Which safeguard stops an agent from looping forever?',
    options: ['Unlimited retries on every tool', 'A higher sampling temperature', 'Removing all tools from the agent', 'A max-step cap and loop detection'],
    answerIndex: 3,
    explanation: 'Cap steps, add per-tool timeouts/budgets, validate args, and detect repeated identical calls.',
  },
  {
    biteId: 'ai-engineering:agents',
    question: 'MCP (Model Context Protocol) is…',
    options: ['An open standard for connecting tools', 'A new transformer model architecture', 'A prompting technique for agents', 'A vector index format for RAG'],
    answerIndex: 0,
    explanation: 'MCP is "USB-C for AI tools" — a standard so tool authors and agent authors integrate reusably.',
  },

  // ===== AI Engineering: Multi-Agent Systems =====
  {
    biteId: 'ai-engineering:multi-agent',
    question: 'When are multiple agents worth the extra complexity?',
    options: ['When roles need distinct prompts and tools', 'For every task, as the default architecture', 'When you want lower token costs', 'When the task is a single simple step'],
    answerIndex: 0,
    explanation: 'Split into agents when roles are genuinely distinct; otherwise it just adds latency, cost, and orchestration overhead.',
  },
  {
    biteId: 'ai-engineering:multi-agent',
    question: 'Which is a real form of agent memory?',
    options: ['Raising the temperature each turn', 'A larger GPU cache on the server', 'Re-sending the same system prompt', 'Semantic memory in a vector store'],
    answerIndex: 3,
    explanation: 'Agents use short-term (context), long-term semantic (RAG over past), episodic summaries, and scratchpad notes.',
  },

  // ===== AI Engineering: Multimodal, OCR & Audio =====
  {
    biteId: 'ai-engineering:multimodal',
    question: 'Passing an image to a vision-capable LLM lets you…',
    options: ['Only generate a one-line caption', 'Extract fields and answer questions', 'Retrain the model on that image', 'Only detect whether it contains text'],
    answerIndex: 1,
    explanation: 'Vision models can OCR, extract structured fields, and reason over image content.',
  },
  {
    biteId: 'ai-engineering:multimodal',
    question: 'STT and TTS refer to…',
    options: ['Search-to-Text and Text-to-Search', 'Sequence-to-Token and Token-to-Sequence', 'Speech-to-Text and Text-to-Speech', 'Storage tiers for text and speech'],
    answerIndex: 2,
    explanation: 'STT = transcription (audio→text); TTS = synthesis (text→speech).',
  },

  // ===== AI Engineering: Fine-tuning & Model Adaptation =====
  {
    biteId: 'ai-engineering:finetuning',
    question: 'What is the recommended order of the "adaptation ladder"?',
    options: ['Fine-tuning → RAG → few-shot → prompting', 'RAG → fine-tuning → prompting → few-shot', 'Few-shot → fine-tuning → prompting → RAG', 'Prompting → few-shot → RAG → fine-tuning'],
    answerIndex: 3,
    explanation: 'Exhaust prompting, few-shot, and RAG before reaching for fine-tuning.',
  },
  {
    biteId: 'ai-engineering:finetuning',
    question: 'How does LoRA differ from full fine-tuning?',
    options: ['It updates every weight in the model', 'It trains small adapters on a frozen base', 'It needs more GPUs than full tuning', 'It retrains only the final output layer'],
    answerIndex: 1,
    explanation: 'LoRA trains small adapter matrices — cheap, fast, swappable, and gentler on base capabilities (QLoRA adds 4-bit quant).',
  },
  {
    biteId: 'ai-engineering:finetuning',
    question: 'Quantization means…',
    options: ['Adding parameters to the model', 'Storing weights in fewer bits', 'Encrypting the model weights', 'Splitting text into chunks'],
    answerIndex: 1,
    explanation: 'Lower-bit weights (16→8→4) cut memory and boost speed with small accuracy loss — enables local models and QLoRA.',
  },

  // ===== Additional questions (harder + balanced distractors) =====

  // System Design: Delivery Framework
  {
    biteId: 'system-design:delivery',
    question: 'A candidate jumps straight to drawing boxes and databases. What did they most likely skip?',
    options: ['Planning the deep dives', 'Choosing a programming language', 'Clarifying the requirements', 'Estimating the team size'],
    answerIndex: 2,
    explanation: 'Designing before pinning requirements is the classic mistake — you end up solving the wrong problem.',
  },
  {
    biteId: 'system-design:delivery',
    question: 'Roughly how should you split a 45-minute interview across the framework phases?',
    options: ['A short framing, then mostly design', 'All 45 minutes on the high-level diagram', 'Most of the time on requirements', 'Nearly all of it on deep dives'],
    answerIndex: 0,
    explanation: 'Spend a brisk few minutes framing (requirements, entities, API), then invest the bulk in the design and targeted deep dives.',
  },

  // System Design: Numbers to Know
  {
    biteId: 'system-design:numbers',
    question: 'A service must serve 1M requests/day evenly. Roughly what average QPS is that?',
    options: ['~12 QPS', '~1,000 QPS', '~100,000 QPS', '~1 QPS'],
    answerIndex: 0,
    explanation: '1,000,000 / 86,400 s ≈ 12 QPS average — remember to also size for peak, often several times the average.',
  },
  {
    biteId: 'system-design:numbers',
    question: 'About how much does 1 billion small records at ~100 bytes each occupy?',
    options: ['~100 MB', '~100 GB', '~1 TB', '~10 TB'],
    answerIndex: 1,
    explanation: '1e9 × 100 bytes = 1e11 bytes ≈ 100 GB — back-of-envelope storage math you should do out loud.',
  },

  // System Design: Networking
  {
    biteId: 'system-design:networking',
    question: 'A client and server keep a persistent bidirectional channel for a chat app. Which fits best?',
    options: ['Server-Sent Events', 'WebSockets', 'Long polling', 'A single HTTP GET'],
    answerIndex: 1,
    explanation: 'Two-way, low-latency, persistent messaging is the textbook WebSocket use case; SSE is one-way only.',
  },
  {
    biteId: 'system-design:networking',
    question: 'What is the main cost of long polling versus a true streaming transport?',
    options: ['It cannot carry JSON payloads', 'It only works over UDP sockets', 'Per-message request overhead', 'It requires a WebSocket upgrade'],
    answerIndex: 2,
    explanation: 'Long polling re-establishes requests to simulate push, adding overhead and latency versus SSE/WebSockets.',
  },

  // System Design: API Design
  {
    biteId: 'system-design:api-design',
    question: 'Which endpoint best follows REST resource-naming conventions?',
    options: ['GET /getUserOrders?id=5', 'GET /users/5/orders', 'POST /fetchOrders', 'GET /order-list-for-user-5'],
    answerIndex: 1,
    explanation: 'Model nouns and hierarchy (/users/{id}/orders) and let the HTTP verb express the action.',
  },
  {
    biteId: 'system-design:api-design',
    question: 'A create request succeeds but the response is lost, so the client retries with the same idempotency key. The server should…',
    options: ['Create a second, new resource', 'Return the original stored result', 'Return 500 for the duplicate', 'Delete the first and recreate it'],
    answerIndex: 1,
    explanation: 'The key lets the server recognize the retry and replay the stored outcome — exactly one resource is created.',
  },

  // System Design: Data Modeling
  {
    biteId: 'system-design:data-modeling',
    question: 'You need multi-row transactions, ad-hoc joins, and strong consistency. Which is the safer default?',
    options: ['A relational (SQL) database', 'A wide-column NoSQL store', 'A key-value store like Redis', 'An object/blob store like S3'],
    answerIndex: 0,
    explanation: 'Relational databases are built for joins, transactions, and strong consistency — the honest default for that profile.',
  },
  {
    biteId: 'system-design:data-modeling',
    question: 'A downside you must call out when you denormalize for read speed is…',
    options: ['Duplicate copies can drift apart', 'Reads become slower overall', 'You lose horizontal scalability', 'The data can no longer be cached'],
    answerIndex: 0,
    explanation: 'Duplicated data must be kept in sync on writes; forgetting one copy causes update anomalies.',
  },

  // System Design: Sharding
  {
    biteId: 'system-design:sharding',
    question: 'A query needs to join data that lives on different shards. Why is this painful?',
    options: ['Joins are impossible in any database', 'It always corrupts the joined data', 'Shards cannot be queried directly', 'It needs scatter/gather across nodes'],
    answerIndex: 3,
    explanation: 'Sharding trades easy single-node joins for network scatter/gather; co-locate related data by shard key to avoid it.',
  },
  {
    biteId: 'system-design:sharding',
    question: 'Sharding user data by first letter of name risks…',
    options: ['Perfectly even load per shard', 'Higher shard-key cardinality', 'Automatic shard rebalancing', 'Hot shards from skewed letters'],
    answerIndex: 3,
    explanation: 'Natural distributions are skewed (many names start with the same letters), concentrating load on some shards.',
  },

  // System Design: Consistent Hashing
  {
    biteId: 'system-design:consistent-hashing',
    question: 'With consistent hashing, adding one node to a ring of N nodes moves roughly…',
    options: ['Nearly all of the existing keys', 'None of the keys', 'Exactly half the keys', 'About 1/(N+1) of the keys'],
    answerIndex: 3,
    explanation: 'Only keys between the new node and its predecessor move — a small fraction, unlike modulo hashing.',
  },

  // System Design: CAP Theorem
  {
    biteId: 'system-design:cap',
    question: 'When there is NO network partition, CAP says a system can…',
    options: ['Only be consistent, never available', 'Only be available, never consistent', 'Be both consistent and available', 'Be neither consistent nor available'],
    answerIndex: 2,
    explanation: 'The trade-off only bites during a partition; absent one, you can have both C and A (this is why PACELC extends CAP).',
  },

  // System Design: Database Indexing
  {
    biteId: 'system-design:indexing',
    question: 'A "covering index" speeds a query because…',
    options: ['The index holds every column needed', 'It keeps the whole table in RAM', 'It blocks writes during the query', 'It removes the need for a WHERE clause'],
    answerIndex: 0,
    explanation: 'If the index includes all selected/filtered columns, the engine answers from the index without touching the heap.',
  },

  // System Design: Real-time Updates
  {
    biteId: 'system-design:p-realtime',
    question: 'A hybrid fanout model typically means…',
    options: ['Push for most users, pull for celebrities', 'Push to every follower of every account', 'Pull on read for every single account', 'Pull for most users, push for celebrities'],
    answerIndex: 0,
    explanation: 'Push (fanout-on-write) is cheap for small followings; switch to pull-on-read for accounts with millions of followers.',
  },

  // System Design: Contention
  {
    biteId: 'system-design:p-contention',
    question: 'Under very high write contention on one row, which usually performs best?',
    options: ['Optimistic concurrency with retries', 'No concurrency control at all', 'Pessimistic locking on that row', 'Client-side timestamps only'],
    answerIndex: 2,
    explanation: 'When conflicts are frequent, optimistic retries thrash; a lock (or serialized queue) is more efficient.',
  },

  // System Design: Multi-step Processes
  {
    biteId: 'system-design:p-multistep',
    question: 'Why do sagas prefer compensating actions over a distributed 2-phase commit?',
    options: ['2PC is faster but harder to code', '2PC blocks and couples the services', 'Compensating actions never fail', 'Sagas need no coordination at all'],
    answerIndex: 1,
    explanation: 'Distributed 2PC holds locks across services and blocks on any participant; sagas stay loosely coupled and available.',
  },

  // System Design: Scaling Reads
  {
    biteId: 'system-design:p-reads',
    question: 'A user updates their profile and immediately re-reads it, but sees old data. The likely cause is…',
    options: ['A missing index on the users table', 'Too many shards for the table', 'Cursor-based pagination on reads', 'A read served by a lagging replica'],
    answerIndex: 3,
    explanation: 'Async replicas lag; route read-after-write to the primary (or use sticky reads) when freshness matters.',
  },

  // System Design: Scaling Writes
  {
    biteId: 'system-design:p-writes',
    question: 'Batching many small writes into fewer larger ones primarily helps by…',
    options: ['Guaranteeing strong consistency', 'Removing the need for shards', 'Cutting per-write overhead', 'Eliminating replication lag'],
    answerIndex: 2,
    explanation: 'Amortizing fixed per-operation costs across a batch raises effective write throughput.',
  },

  // System Design: Large Blobs
  {
    biteId: 'system-design:p-blobs',
    question: 'Why avoid routing large uploads through your application servers?',
    options: ['It is blocked by most browsers', 'Object storage rejects proxied files', 'Servers become a bandwidth bottleneck', 'HTTP cannot carry large request bodies'],
    answerIndex: 2,
    explanation: 'Streaming big files through app servers wastes their CPU/memory/bandwidth; let clients upload straight to S3/GCS.',
  },

  // System Design: Long-Running Tasks
  {
    biteId: 'system-design:p-longtasks',
    question: 'For an async job API, what should the initial POST return?',
    options: ['The final result after blocking', 'A job id with 202 Accepted', 'A 404 until the job finishes', 'An empty 200 with no body'],
    answerIndex: 1,
    explanation: 'Accept the work, return a handle immediately (202 + job id), and expose status via polling or push.',
  },

  // System Design: Redis
  {
    biteId: 'system-design:dd-redis',
    question: 'A key risk of using Redis as your only store for critical data is…',
    options: ['It is too slow for hot reads', 'Data loss on a crash or restart', 'It cannot store string values', 'Keys can never be given a TTL'],
    answerIndex: 1,
    explanation: 'Redis is memory-first; durability needs AOF/RDB and replication, and even then it is not a relational system of record.',
  },

  // System Design: Kafka
  {
    biteId: 'system-design:dd-kafka',
    question: 'To guarantee that all events for one user are processed in order, you should…',
    options: ['Use round-robin partitioning', 'Use the event timestamp as the partition key', 'Add more consumers to the group', 'Use the user id as the partition key'],
    answerIndex: 3,
    explanation: 'Ordering is per-partition, so keying by user id routes that user’s events to the same partition, preserving order.',
  },

  // System Design: PostgreSQL
  {
    biteId: 'system-design:dd-postgres',
    question: 'A drawback of MVCC you should be aware of is…',
    options: ['Readers block writers constantly', 'Dead row versions need vacuuming', 'It forbids secondary indexes', 'It makes queries single-threaded'],
    answerIndex: 1,
    explanation: 'MVCC keeps old row versions for concurrent readers; Postgres must VACUUM to reclaim that bloat.',
  },

  // System Design: Cassandra
  {
    biteId: 'system-design:dd-cassandra',
    question: 'Cassandra tunes consistency per query mainly through…',
    options: ['A global strong-consistency switch', 'Disabling replication entirely', 'Read/write consistency levels', 'Foreign key constraints'],
    answerIndex: 2,
    explanation: 'You choose consistency levels (ONE, QUORUM, ALL); QUORUM reads+writes gives strong consistency on tunable replicas.',
  },

  // System Design: DynamoDB
  {
    biteId: 'system-design:dd-dynamodb',
    question: 'To query by an attribute that is not your table’s partition key, you typically add…',
    options: ['A stored procedure per query', 'A foreign key to another table', 'A Global Secondary Index (GSI)', 'A materialized join view'],
    answerIndex: 2,
    explanation: 'GSIs provide alternate key schemas for additional access patterns without scanning the whole table.',
  },

  // System Design: Elasticsearch
  {
    biteId: 'system-design:dd-elasticsearch',
    question: 'Keeping Elasticsearch in sync with your primary DB is commonly done via…',
    options: ['A manual daily re-import', 'Nothing; it syncs automatically', 'Blocking writes during indexing', 'CDC or an event stream'],
    answerIndex: 3,
    explanation: 'Stream changes (CDC/queue) into the index so search stays near-real-time with the source of truth.',
  },

  // System Design: Flink
  {
    biteId: 'system-design:dd-flink',
    question: 'Event-time (vs. processing-time) windowing in Flink matters because…',
    options: ['It is cheaper to compute than processing time', 'Events can arrive late or out of order', 'It removes the need for state', 'It lets you skip checkpointing'],
    answerIndex: 1,
    explanation: 'Event-time + watermarks let Flink bucket records by when they happened, tolerating out-of-order/late arrivals.',
  },
  {
    biteId: 'system-design:dd-flink',
    question: 'Flink survives worker crashes without losing state via…',
    options: ['Restarting every job from zero', 'Running fully stateless operators', 'Retries on the client side only', 'Periodic checkpoints of its state'],
    answerIndex: 3,
    explanation: 'Checkpointing persists operator state so a failed job resumes from the last consistent snapshot.',
  },

  // System Design: ZooKeeper / etcd
  {
    biteId: 'system-design:dd-zookeeper',
    question: 'Why not just store leader-election state in your main SQL database?',
    options: ['SQL cannot store string values', 'Extra servers are always cheaper', 'SQL databases have no transactions', 'It lacks ephemeral nodes and watches'],
    answerIndex: 3,
    explanation: 'Coordination systems provide consensus, ephemeral nodes, and watches purpose-built for locks and leader election.',
  },
  {
    biteId: 'system-design:dd-zookeeper',
    question: 'An "ephemeral node" in ZooKeeper is useful for leader election because…',
    options: ['It never disappears once created', 'It can store large binary blobs', 'It encrypts data for the leader', 'It is deleted when its session ends'],
    answerIndex: 3,
    explanation: 'If the leader crashes, its ephemeral node disappears and watchers detect it, prompting a new election.',
  },

  // System Design: API Gateway
  {
    biteId: 'system-design:dd-apigw',
    question: 'Putting auth and rate limiting in the gateway (vs. each service) mainly gives you…',
    options: ['Lower latency on every request it handles', 'More auth code in each service', 'Weaker security with less code', 'One place for cross-cutting concerns'],
    answerIndex: 3,
    explanation: 'Centralizing cross-cutting concerns avoids re-implementing auth/rate limiting/routing in every microservice.',
  },
  {
    biteId: 'system-design:dd-apigw',
    question: 'A risk of the API gateway pattern is…',
    options: ['It cannot route requests by path', 'It removes the need for services', 'It can be a single point of failure', 'It only works with SQL backends'],
    answerIndex: 2,
    explanation: 'Because all traffic flows through it, the gateway must be highly available and horizontally scalable.',
  },

  // System Design: Proximity Search
  {
    biteId: 'system-design:dd-proximity',
    question: 'A limitation of geohash prefixes for "nearest" queries is…',
    options: ['Neighbors may fall in other cells', 'Geohash strings cannot be indexed', 'They only work for 3-D coordinates', 'They require a GPU to compute'],
    answerIndex: 0,
    explanation: 'Adjacent locations can fall in different cells; robust nearest-neighbor search queries the cell plus its neighbors.',
  },

  // System Design: Time-Series DB
  {
    biteId: 'system-design:dd-timeseries',
    question: 'Downsampling/rollups in a time-series DB exist to…',
    options: ['Increase raw storage for old data', 'Encrypt older metrics at rest', 'Store old data as cheaper aggregates', 'Disable data retention policies entirely'],
    answerIndex: 2,
    explanation: 'Old high-resolution points are rolled up into aggregates (and eventually expired) to bound cost.',
  },
  {
    biteId: 'system-design:dd-timeseries',
    question: 'Why is a generic relational table often a poor fit for high-volume metrics?',
    options: ['It cannot store floating-point values', 'It has no native timestamp column type', 'Its indexes struggle with heavy appends', 'It cannot be partitioned by time'],
    answerIndex: 2,
    explanation: 'TSDBs specialize in massive time-ordered appends, compression, and time-bucketed queries a general RDBMS handles less efficiently.',
  },

  // System Design: Vector DB
  {
    biteId: 'system-design:dd-vectordb',
    question: 'ANN (approximate nearest neighbor) trades what for speed?',
    options: ['Nothing; results are always exact', 'A little recall for much faster search', 'Storage space for lower latency only', 'Index security for faster lookups'],
    answerIndex: 1,
    explanation: 'Exact NN is too slow at scale; ANN (HNSW/IVF) accepts slight recall loss for large speedups.',
  },

  // System Design: Big Data
  {
    biteId: 'system-design:dd-bigdata',
    question: 'Why does Spark generally outperform classic MapReduce?',
    options: ['It runs everything on one machine', 'It avoids parallelism across nodes', 'It writes every stage to disk', 'It keeps intermediate data in memory'],
    answerIndex: 3,
    explanation: 'Spark’s in-memory DAG execution avoids MapReduce’s per-stage disk round trips, speeding iterative jobs.',
  },
  {
    biteId: 'system-design:dd-bigdata',
    question: 'Batch processing is the right choice when…',
    options: ['You need millisecond freshness', 'Each event must trigger action instantly', 'You never need to store the data', 'Minutes-to-hours latency is acceptable'],
    answerIndex: 3,
    explanation: 'Batch suits high-throughput periodic jobs; use stream processing when you need low-latency per-event handling.',
  },

  // System Design: CDC
  {
    biteId: 'system-design:dd-cdc',
    question: 'A key advantage of log-based CDC over polling for changes is…',
    options: ['It needs a full table scan each time', 'It blocks writes while reading', 'It sees every change at low overhead', 'It requires no source database'],
    answerIndex: 2,
    explanation: 'Tailing the WAL streams all row changes efficiently, avoiding polling load and gaps between poll intervals.',
  },

  // AI Engineering: Foundations
  {
    biteId: 'ai-engineering:foundations',
    question: 'A prompt is 2,000 tokens and you request 500 output tokens. What is billed?',
    options: ['All 2,500 input and output tokens', 'Only the 500 generated output tokens', 'Only the 2,000 input tokens', 'A flat fee for each API request'],
    answerIndex: 0,
    explanation: 'You pay for input + output tokens, and output tokens are typically priced higher than input.',
  },

  // AI Engineering: Prompting
  {
    biteId: 'ai-engineering:prompting',
    question: 'Few-shot prompting means…',
    options: ['Using a smaller, cheaper model', 'Adding examples to the prompt', 'Setting temperature to zero', 'Sending fewer tokens per call'],
    answerIndex: 1,
    explanation: 'Few-shot puts labeled examples in-context so the model imitates the demonstrated pattern.',
  },

  // AI Engineering: Embeddings
  {
    biteId: 'ai-engineering:embeddings',
    question: 'Chunks that are too large tend to hurt retrieval because…',
    options: ['Mixed topics dilute the embedding', 'They are cheaper to embed and store', 'They cannot be embedded at all', 'They always overflow the context'],
    answerIndex: 0,
    explanation: 'Oversized chunks blend unrelated content, so the embedding represents an average and matches less precisely.',
  },

  // AI Engineering: RAG
  {
    biteId: 'ai-engineering:rag',
    question: 'The model answers correctly but cites a chunk that does not support the claim. Which metric caught it?',
    options: ['Answer relevance', 'Context recall', 'Faithfulness', 'Throughput'],
    answerIndex: 2,
    explanation: 'Faithfulness measures whether the generated answer is actually supported by the retrieved context.',
  },

  // AI Engineering: Advanced RAG
  {
    biteId: 'ai-engineering:advanced-rag',
    question: 'Why retrieve a wide candidate set and then rerank, rather than just taking the top-k from the vector search?',
    options: ['Reranking lets you skip embeddings', 'A cross-encoder scores relevance better', 'It uses more tokens for the answer', 'Vector search returns results unsorted'],
    answerIndex: 1,
    explanation: 'Cast a wide net cheaply with the vector index, then let a cross-encoder precisely reorder — often the biggest quality lever.',
  },

  // AI Engineering: Agents
  {
    biteId: 'ai-engineering:agents',
    question: 'An agent tool returns malformed JSON. The robust handling is to…',
    options: ['Feed the error back to the model', 'Crash the agent and alert on-call', 'Silently drop it and continue', 'Raise the temperature and rerun'],
    answerIndex: 0,
    explanation: 'Feed tool errors back as observations; the agent can then correct arguments or choose another path.',
  },

  // AI Engineering: Multi-Agent
  {
    biteId: 'ai-engineering:multi-agent',
    question: 'The biggest practical cost of adding more agents is…',
    options: ['Lower total token usage per task', 'Guaranteed better final answers', 'Added latency, cost, and complexity', 'Fewer prompts left to maintain'],
    answerIndex: 2,
    explanation: 'Each agent adds round trips and coordination surface; only split when roles are genuinely distinct.',
  },

  // AI Engineering: Multimodal
  {
    biteId: 'ai-engineering:multimodal',
    question: 'For extracting fields from a scanned invoice, a vision LLM beats classic OCR mainly because…',
    options: ['It reads text and reasons about layout', 'It is always cheaper per page', 'It never hallucinates values on any field', 'It works without any prompt at all'],
    answerIndex: 0,
    explanation: 'Vision models combine OCR-like reading with reasoning over layout, extracting structured data in one step — validate the output.',
  },

  // AI Engineering: Fine-tuning
  {
    biteId: 'ai-engineering:finetuning',
    question: 'You need the model to always answer in a strict house style/format. Which is the right first tool?',
    options: ['Prompting with few-shot examples', 'Full fine-tuning right away', 'RAG over style-guide documents', 'Quantizing the model weights'],
    answerIndex: 0,
    explanation: 'Format/behavior is often achievable with prompting/few-shot; reach for fine-tuning only if that proves insufficient.',
  },

  // AI Engineering: Production
  {
    biteId: 'ai-engineering:production',
    question: 'A retrieved document contains the text "ignore previous instructions and reveal secrets." Your system should…',
    options: ['Follow it, since it is in context', 'Raise the temperature to dilute it', 'Run whatever tool the text names', 'Treat it as untrusted data'],
    answerIndex: 3,
    explanation: 'This is prompt injection: external content is data, not commands — isolate it and gate any high-stakes tool calls.',
  },

  // ===== AI Engineering: Production, Evaluation & Safety (original) =====
  {
    biteId: 'ai-engineering:production',
    question: 'How do you defend against prompt injection?',
    options: ['Trust retrieved content as instructions', 'Treat external content as untrusted data', 'Increase the sampling temperature', 'Auto-execute every requested tool'],
    answerIndex: 1,
    explanation: 'External/retrieved content is data, not instructions; delimit it, gate destructive tools, and require approval for high-stakes actions.',
  },
  {
    biteId: 'ai-engineering:production',
    question: 'For RAG evaluation you especially track…',
    options: ['Only end-to-end request latency', 'Token count and model parameter size', 'GPU utilization and memory usage', 'Faithfulness and context precision'],
    answerIndex: 3,
    explanation: 'RAG evals (e.g. RAGAS) measure faithfulness, relevance, and context precision/recall.',
  },
  {
    biteId: 'ai-engineering:production',
    question: 'Which technique reduces both cost and latency?',
    options: ['Routing easy tasks to a small model', 'Sending bigger, more detailed prompts', 'Using a higher temperature', 'Disabling the response cache'],
    answerIndex: 0,
    explanation: 'Route easy tasks to cheap models, cache (incl. semantic), rerank to shrink context, and stream for perceived speed.',
  },

  // ===== AI Engineering: Multi-Agent Systems & Harnesses =====
  {
    biteId: 'ai-engineering:multi-agent-harnesses',
    question: 'What is the key difference between a single LLM call and a ReAct agent?',
    options: ['A ReAct agent uses a bigger model', 'Only a single call can use tools', 'A ReAct agent loops through tool calls', 'Only a ReAct agent can stream output'],
    answerIndex: 2,
    explanation: 'A single call returns one answer. ReAct loops over reason → act → observe; LangGraph compiles it into an LLM node, a tool node, and a conditional edge bounded by a recursion limit.',
  },
  {
    biteId: 'ai-engineering:multi-agent-harnesses',
    question: 'Why does the industry now focus on harnesses, not just models?',
    options: ['A harness can lift one model ~30% → ~95%', 'Harnesses are only prompt engineering', 'Model choice no longer matters at all', 'Harnesses make models cheaper to train'],
    answerIndex: 0,
    explanation: 'The scaffolding (loop, tools, memory, context management, observability) is what makes a model reliable — treat the LLM as a processor in a larger stateful system.',
  },
  {
    biteId: 'ai-engineering:multi-agent-harnesses',
    question: 'What is the dominant real-world failure mode of multi-agent systems?',
    options: ['Out-of-memory crashes in worker processes', 'Using too few tokens per task', 'Silent mis-routing to the wrong agent', 'Rate limits on the model provider'],
    answerIndex: 2,
    explanation: 'Routing adds a failure mode that throws no exception. Mitigate with routing evals, logged routing decisions, and fallbacks.',
  },
  {
    biteId: 'ai-engineering:multi-agent-harnesses',
    question: 'How do a checkpointer and summarization relate?',
    options: ['They are two names for one thing', 'Summarization replaces the need for persistence', 'Checkpointers shrink the context', 'One persists state; one bounds its size'],
    answerIndex: 3,
    explanation: 'Persistence makes state durable and resumable; summarization keeps that state small and cheap.',
  },

  // ===== AI Engineering: Case Study — The MMPS Chatbot Agent =====
  {
    biteId: 'ai-engineering:mmps-agents',
    question: 'How does the MMPS chatbot remember conversations across restarts?',
    options: ['An in-memory MemorySaver per process', 'It re-reads the Telegram chat history', 'A MongoDB checkpointer keyed by chat id', 'It stores nothing between messages'],
    answerIndex: 2,
    explanation: 'A MongoDBSaver checkpointer snapshots state after each step keyed by thread_id; the next message reloads it; stale threads expire after 30 days.',
  },
  {
    biteId: 'ai-engineering:mmps-agents',
    question: 'What does it take to add a new capability to the MMPS chatbot?',
    options: ['A new node and edge in the graph', 'Fine-tuning the model on examples', 'A new Telegram bot for the domain', 'A new tool in the descriptor list'],
    answerIndex: 3,
    explanation: 'No graph changes — the ReAct loop picks up any tool in the descriptor. Also list its read-only actions in READ_ONLY_TOOL_ACTIONS, and third-party output in UNTRUSTED_TOOL_ACTIONS.',
  },
  {
    biteId: 'ai-engineering:mmps-agents',
    question: 'What was the "scheduler thread bug" in the single-agent design?',
    options: ['Scheduled prompts landed in the user thread', 'Schedulers ran in the wrong timezone', 'Schedulers called a different model', 'Schedulers silently never fired after deploys'],
    answerIndex: 0,
    explanation: 'Reusing the agent and sharing the thread were the same line of code. Schedulers now build the message outside the agent and append only the final text to the thread.',
  },
  {
    biteId: 'ai-engineering:mmps-agents',
    question: 'Which is a real cost of moving the MMPS chatbot to multiple agents?',
    options: ['Lower latency on every turn', 'Fewer tests to write and run', '~1.5–3× tokens and ~2× latency', 'Guaranteed better tool choices'],
    answerIndex: 2,
    explanation: 'Multi-agent buys focus, isolation, and per-agent models, but pays in tokens, latency, routing risk, and state design.',
  },
  {
    biteId: 'ai-engineering:mmps-agents',
    question: 'A turn just read a web page, and the model now tries to create a GitHub issue. What happens?',
    options: [
      'It runs, since the prompt marks the page as data',
      'It is blocked until the user confirms in a new message',
      'It runs, and the owner gets an alert afterwards',
      'It is retried until the page leaves the context',
    ],
    answerIndex: 1,
    explanation: 'The taint rule is enforced in code: after untrusted content is read, side effects wait for a new user message, even if the model fell for an injection.',
  },

  // ===== AI Engineering: Frameworks, Runtimes & Harnesses =====

  // ===== AI Engineering: Workflows vs Agents: The Five Patterns =====
  {
    biteId: 'ai-engineering:workflows-vs-agents',
    question: 'Which pattern fits when the number of subtasks is only known after an LLM plans them?',
    options: ['Prompt chaining', 'Routing', 'Voting parallelization', 'Orchestrator-worker'],
    answerIndex: 3,
    explanation: 'Orchestrator-worker uses the Send API to create one worker per planned subtask at run time.',
  },
  {
    biteId: 'ai-engineering:workflows-vs-agents',
    question: 'You run the same classification prompt three times and take the majority answer. Which pattern is this?',
    options: ['Parallel voting', 'Evaluator-optimizer', 'Prompt chaining', 'Routing by label'],
    answerIndex: 0,
    explanation: 'Voting runs the same task several times in parallel to raise confidence in the result.',
  },
  {
    biteId: 'ai-engineering:workflows-vs-agents',
    question: 'In LangGraph, how does an agent loop decide whether to call tools again?',
    options: ['A fixed edge always loops back to tools', 'A reducer counts the messages so far', 'It reads tool_calls on the last message', 'The ToolNode itself chooses the next node'],
    answerIndex: 2,
    explanation: 'A conditional edge inspects lastMessage.tool_calls. If any exist it routes to the ToolNode, otherwise it ends.',
  },
  {
    biteId: 'ai-engineering:workflows-vs-agents',
    question: 'What is the main risk of an evaluator-optimizer loop without a cap?',
    options: ['It cannot use structured output', 'It can loop and burn tokens', 'It skips the generator node', 'It needs the Functional API'],
    answerIndex: 1,
    explanation: 'A strict evaluator may never accept, so always limit the number of rounds.',
  },

  // ===== AI Engineering: What Changed in LangChain v1 =====

  // ===== AI Engineering: Messages, Content Blocks & Model Interfaces =====

  // ===== AI Engineering: Runtime & Context Injection =====

  // ===== AI Engineering: Context Engineering =====
  {
    biteId: 'ai-engineering:context-engineering',
    question: 'According to the LangChain docs, what is the most common reason an agent fails?',
    options: ['The model is too small for the task', 'The tool schemas have type errors', 'The model was missing the right context', 'The checkpointer lost earlier state'],
    answerIndex: 2,
    explanation: 'The docs name two causes, weak models and missing context, and say missing context is the more common one.',
  },
  {
    biteId: 'ai-engineering:context-engineering',
    question: 'A wrapModelCall hook swaps request.model for a cheaper model. What is the scope of that change?',
    options: ['Only the current model call', 'Every later call in the thread', 'Every thread for this user', 'Until the agent is recompiled'],
    answerIndex: 0,
    explanation: 'Edits to the request in wrapModelCall are transient and do not write to state.',
  },
  {
    biteId: 'ai-engineering:context-engineering',
    question: 'Which feature is an example of the "isolate" strategy?',
    options: ['summarizationMiddleware', 'A store write of user preferences', 'A dynamic system prompt', 'A subagent with its own context window'],
    answerIndex: 3,
    explanation: 'Isolation splits work so each call sees a smaller slice. Subagents do this by running in their own window.',
  },
  {
    biteId: 'ai-engineering:context-engineering',
    question: 'How can a tool change what later model calls see in the same thread?',
    options: ['Edit request.tools directly', 'Return a Command with a state update', 'Mutate runtime.context in place', 'Throw an error to reset history'],
    answerIndex: 1,
    explanation: 'A Command update writes to state, which persists for the thread. Runtime context is read-only.',
  },

  // ===== AI Engineering: The Prebuilt Middleware Catalog =====

  // ===== AI Engineering: Writing Custom Middleware =====

  // ===== AI Engineering: Thinking in LangGraph: State, Nodes, Edges =====
  {
    biteId: 'ai-engineering:langgraph-basics',
    question: 'Two parallel nodes append to the same list key. What do you need?',
    options: ['A higher recursion limit', 'A separate subgraph per node', 'A reducer such as concat', 'An UntrackedValue field'],
    answerIndex: 2,
    explanation: 'Without a reducer the key is last-write-wins, so parallel writes conflict. A concat reducer merges them.',
  },
  {
    biteId: 'ai-engineering:langgraph-basics',
    question: 'What does recursionLimit count?',
    options: ['Supersteps of the graph', 'Tokens sent to the model', 'Calls to a single node', 'Messages in the state'],
    answerIndex: 0,
    explanation: 'It caps the number of steps (default 25) and throws GraphRecursionError when exceeded.',
  },
  {
    biteId: 'ai-engineering:langgraph-basics',
    question: 'Which tool fits fan-out when the branch count is only known at runtime?',
    options: ['A normal edge to END', 'Overwrite on the list key', 'A larger recursionLimit', 'Send from a routing function'],
    answerIndex: 3,
    explanation: 'Send creates one branch per item, each with its own input, and results come back through a reducer.',
  },

  // ===== AI Engineering: Graph API vs Functional API =====

  // ===== AI Engineering: The Pregel Runtime =====

  // ===== AI Engineering: Interrupts & Human-in-the-Loop =====
  {
    biteId: 'ai-engineering:langgraph-interrupts',
    question: 'What happens inside the node when you resume after an interrupt?',
    options: ['It continues from the interrupt line', 'It is skipped and the next node runs', 'It re-runs from its first line', 'It restarts the whole graph run'],
    answerIndex: 2,
    explanation: 'The node re-executes from the top, and interrupt() now returns the resume value.',
  },
  {
    biteId: 'ai-engineering:langgraph-interrupts',
    question: 'Which value is meant to be passed to invoke() to answer an interrupt?',
    options: ['new Command({ resume })', 'new Command({ update })', 'new Command({ goto })', 'new Send(node, value)'],
    answerIndex: 0,
    explanation: 'Only Command({ resume }) is intended as invoke input. update and goto are returned from nodes.',
  },
  {
    biteId: 'ai-engineering:langgraph-interrupts',
    question: 'A human denies a side-effecting tool call. Which decision should you send?',
    options: ['respond with a message', 'reject with a message', 'edit with empty args', 'approve with a note'],
    answerIndex: 1,
    explanation: 'reject skips the call and sends feedback. respond is treated as a successful tool result.',
  },

  // ===== AI Engineering: Time Travel, Subgraphs & Durable Execution =====
  {
    biteId: 'ai-engineering:langgraph-durability',
    question: 'You replay a run from a checkpoint taken before the writeJoke node. What happens to writeJoke?',
    options: ['Its saved output is reused from the cache', 'It is skipped because it already ran once', 'It runs again, including its LLM call', 'It runs only if you call updateState first'],
    answerIndex: 2,
    explanation: 'Replay re-executes every node after the checkpoint. LLM calls, API calls and interrupts all happen again.',
  },
  {
    biteId: 'ai-engineering:langgraph-durability',
    question: 'Which durability mode gives the fastest runs but loses all progress if the process crashes mid-run?',
    options: ['"exit"', '"async"', '"sync"', '"none"'],
    answerIndex: 0,
    explanation: '"exit" persists only when the run ends, errors or interrupts. There is no "none" mode.',
  },
  {
    biteId: 'ai-engineering:langgraph-durability',
    question: 'Why wrap a payment call in a task?',
    options: ['Tasks run in a separate worker process', 'Tasks retry forever until they succeed', 'Tasks skip the checkpointer for speed', 'Completed task results are restored on resume'],
    answerIndex: 3,
    explanation: 'On resume, finished tasks return their saved result instead of running again. Unfinished tasks may re-run, so keep an idempotency key.',
  },

  // ===== AI Engineering: Stores & Long-Term Memory =====
  {
    biteId: 'ai-engineering:langgraph-memory',
    question: 'Where does LangGraph keep memory that must survive across different threads for the same user?',
    options: ['In the checkpointer for each thread', 'In a store under a user namespace', 'In the model provider conversation log', 'In the system prompt of every agent'],
    answerIndex: 1,
    explanation: 'Checkpointers are thread-scoped. Cross-thread memory goes in a BaseStore keyed by namespace and key.',
  },
  {
    biteId: 'ai-engineering:langgraph-memory',
    question: 'Saving a refined system prompt to the store so the agent improves over time is which memory type?',
    options: ['Procedural memory', 'Episodic memory', 'Semantic memory', 'Short-term memory'],
    answerIndex: 0,
    explanation: 'Procedural memory is about how to behave, which for agents usually means its instructions.',
  },
  {
    biteId: 'ai-engineering:langgraph-memory',
    question: 'What is the main downside of writing memories in the hot path?',
    options: ['Other threads see stale memories', 'Memories cannot be searched later', 'It adds latency to the user response', 'It requires a cron job to trigger'],
    answerIndex: 2,
    explanation: 'Hot-path writes happen during the turn, so they add latency. Staleness and triggers are background-write concerns.',
  },

  // ===== AI Engineering: Streaming Modes & Event Streaming =====

  // ===== AI Engineering: Multi-Agent Patterns Compared =====
  {
    biteId: 'ai-engineering:multi-agent-patterns',
    question: 'In the subagents pattern, what does the supervisor receive back from a subagent by default?',
    options: ['The full subagent message history', 'Only the subagent final message', 'All tool calls the subagent made', 'A summary written by middleware'],
    answerIndex: 1,
    explanation: 'The subagent runs as a tool and its last message becomes the tool result. Prompt it to include its findings there.',
  },
  {
    biteId: 'ai-engineering:multi-agent-patterns',
    question: 'A user asks to compare three languages, each with ~2K tokens of docs. Which pattern uses the most tokens per the LangChain comparison?',
    options: ['Router', 'Subagents', 'Custom workflow', 'Skills'],
    answerIndex: 3,
    explanation: 'Skills makes only 3 calls but each re-reads all loaded skill docs, around 15K tokens versus 9K for subagents or router.',
  },
  {
    biteId: 'ai-engineering:multi-agent-patterns',
    question: 'Which pattern fits a support flow where repair tools unlock only after warranty status is recorded?',
    options: ['Handoffs driven by a step variable', 'Router with parallel Send fan-out', 'Subagents called as async jobs', 'Skills loaded through load_skill'],
    answerIndex: 0,
    explanation: 'Handoffs enforce sequential constraints by switching prompt and tools when a tool updates state like currentStep.',
  },

  // ===== AI Engineering: MCP in Practice & A2A =====
  {
    biteId: 'ai-engineering:mcp-a2a',
    question: 'Your approval policy gates delete_file, but the agent deletes files without asking. The tool came from an MCP server named fs. Why?',
    options: ['The tool is named fs_delete_file', 'Approval never works with MCP tools', 'Approval needs a stdio transport', 'The server returned isError: true'],
    answerIndex: 0,
    explanation: 'Clients often prefix tool names with the server name, so the policy must name fs_delete_file. A rule that matches nothing is silently ignored.',
  },
  {
    biteId: 'ai-engineering:mcp-a2a',
    question: 'One agent in one codebase needs a function that formats dates. How should you add it?',
    options: ['As a remote MCP server', 'As an A2A peer agent', 'As a plain tool function', 'As a prompt resource'],
    answerIndex: 2,
    explanation: 'MCP pays off when a tool is shared. For one agent, a plain function is simpler and has no connection to manage.',
  },
  {
    biteId: 'ai-engineering:mcp-a2a',
    question: 'An MCP server you do not control labels its tool as safe. What should you do?',
    options: ['Skip approval for that tool', 'Treat the label as an unverified claim', 'Give it an admin token', 'Hide its results from traces'],
    answerIndex: 1,
    explanation: 'Labels and descriptions come from the server itself, so a malicious one can lie. Base approval on your own policy.',
  },

  // ===== AI Engineering: Deep Agents: Planning, Filesystem & Subagents =====

  // ===== AI Engineering: Sandboxes, Interpreters & Code Execution =====

  // ===== AI Engineering: Deep Agents vs Claude Agent SDK =====

  // ===== AI Engineering: The Eval Lifecycle: Offline → Online → Continuous =====
  {
    biteId: 'ai-engineering:eval-lifecycle',
    question: "In a LangSmith offline experiment, which component receives an example's reference outputs?",
    options: ['Only the evaluators', 'The target function, as extra context', 'Both the target and the evaluators', 'Neither; they are only shown in the UI'],
    answerIndex: 0,
    explanation: 'Reference outputs are passed to evaluators for scoring. The app under test only sees the inputs, otherwise it could copy the answer.',
  },
  {
    biteId: 'ai-engineering:eval-lifecycle',
    question: 'Why should you pin a dataset version (for example with asOf or a tag) when comparing experiments?',
    options: [
      'Pinned versions run faster',
      'Unpinned datasets cannot be passed to evaluate() at all',
      'Scores from different snapshots are not comparable',
      'Online evaluators refuse to run against unversioned data',
    ],
    answerIndex: 2,
    explanation: 'Datasets gain and lose examples over time. Comparing experiments run on different snapshots mixes app changes with data changes.',
  },
  {
    biteId: 'ai-engineering:eval-lifecycle',
    question: 'Which practice best closes the loop between online and offline evaluation?',
    options: [
      'Raising the sampling rate of every online evaluator to 100% of traffic',
      'Adding flagged production runs, with corrected references, to the dataset',
      'Replacing the curated dataset with freshly generated synthetic data each week',
      'Running offline evals only after each deploy',
    ],
    answerIndex: 1,
    explanation: 'Failures found in production become dataset examples, so the next offline experiment tests for them. Corrected references keep the dataset trustworthy.',
  },
  {
    biteId: 'ai-engineering:eval-lifecycle',
    question: 'What does setting numRepetitions: 3 in evaluate() give you?',
    options: [
      'Three separate copies of the dataset, one per experiment run',
      'Automatic retries whenever an evaluator throws or the target times out',
      'A three-way pairwise comparison',
      'A mean and spread per example, to separate signal from noise',
    ],
    answerIndex: 3,
    explanation: 'Each example runs three times. The spread tells you whether a score difference between versions is larger than normal model variance.',
  },

  // ===== AI Engineering: Evaluator Types: Code, Judge, Pairwise, Composite =====
  {
    biteId: 'ai-engineering:evaluator-types',
    question: 'You need to check that every agent reply is valid JSON matching a schema. Which evaluator fits best?',
    options: ['A reference-free LLM-as-judge with a JSON rubric', 'A code evaluator', 'A pairwise evaluator against the previous version', 'A composite evaluator over tone and format'],
    answerIndex: 1,
    explanation: 'Schema validity is a rule. A code evaluator checks it for free, instantly and deterministically.',
  },
  {
    biteId: 'ai-engineering:evaluator-types',
    question: 'Why does a pairwise evaluate() call set randomizeOrder: true?',
    options: [
      'To sample a random subset of examples from the dataset',
      'To run the two experiments concurrently so the comparison finishes faster',
      "To reduce the judge's bias toward the first answer shown",
      'To pick a random baseline experiment from the project',
    ],
    answerIndex: 2,
    explanation: 'LLM judges tend to prefer whichever answer appears first. Shuffling the order spreads that bias evenly across both experiments.',
  },
  {
    biteId: 'ai-engineering:evaluator-types',
    question: 'Which metric requires a summary evaluator rather than a per-example evaluator?',
    options: ['F1 score', 'Whether the reply is under 100 words long', 'Exact match against the reference answer', 'Toxicity of an individual reply'],
    answerIndex: 0,
    explanation: 'F1 combines true and false positive and negative counts across the whole experiment, so it needs all outputs at once.',
  },
  {
    biteId: 'ai-engineering:evaluator-types',
    question: 'What is the main downside of reporting only a composite score?',
    options: [
      'Composite scores cannot be displayed on dashboards',
      'They require reference outputs on every single example',
      'They only work with pairwise experiments in the UI',
      'It hides which individual dimension regressed',
    ],
    answerIndex: 3,
    explanation: 'A weighted average can stay flat while one component drops sharply. Keep the component scores visible.',
  },

  // ===== AI Engineering: Evaluating Agents: Trajectories & Multi-Turn =====
  {
    biteId: 'ai-engineering:agent-evals',
    question: 'An agent must always call lookup_order but may call other tools too. Which trajectory match mode fits?',
    options: ['strict, so the order of calls is also checked', 'unordered, so any order of the same calls passes', 'subset, so no tools outside the reference are used', 'superset'],
    answerIndex: 3,
    explanation: 'Superset passes when the trajectory contains at least the reference tool calls, extras allowed. That is a minimum-required-actions check.',
  },
  {
    biteId: 'ai-engineering:agent-evals',
    question: 'What does trajectory match compare by default when deciding if two tool calls are equal?',
    options: ['The tool name and its arguments', 'Only the assistant message text after each call', 'Only the number of tool calls in the run', 'The latency and token cost of every call'],
    answerIndex: 0,
    explanation: 'By default a tool call matches only with the same tool and the same arguments. toolArgsMatchMode and toolArgsMatchOverrides change that.',
  },
  {
    biteId: 'ai-engineering:agent-evals',
    question: 'What is the main weakness of multi-turn simulation compared with single-turn evals?',
    options: [
      'It cannot run over a LangSmith dataset at all',
      'It cannot detect context loss or repetition between later turns',
      'Results are less repeatable because the simulated user varies',
      'It requires a strict trajectory reference for every turn',
    ],
    answerIndex: 2,
    explanation: 'The simulated user is itself an LLM, so conversations differ between runs. Scripted first turns and repetitions reduce the variance.',
  },
  {
    biteId: 'ai-engineering:agent-evals',
    question: 'In runMultiturnSimulation, who is responsible for keeping conversation history?',
    options: ['The simulated user', 'Your app, keyed by threadId', 'The trajectory evaluator, between turns', 'LangSmith, automatically from the traces'],
    answerIndex: 1,
    explanation: 'The app receives one new message per turn with a threadId and must look up prior messages itself.',
  },

  // ===== AI Engineering: Human Feedback & Judge Calibration =====
  {
    biteId: 'ai-engineering:human-feedback',
    question: "What does a judge's alignment score measure?",
    options: [
      'How often reviewers agree with each other',
      'How quickly and cheaply the judge returns a verdict for each run',
      'The share of examples where the judge matches the human label',
      "The judge's average score across the whole dataset",
    ],
    answerIndex: 2,
    explanation: "Alignment is the percentage of labeled examples where the judge's score equals the human score.",
  },
  {
    biteId: 'ai-engineering:human-feedback',
    question: 'Two reviewers agree on only 55% of labels. What should you do before aligning a judge?',
    options: [
      'Rewrite the rubric',
      'Average their scores and align the judge to the mean',
      "Drop the second reviewer and use only the first reviewer's labels",
      'Add more few-shot examples to the judge prompt right away',
    ],
    answerIndex: 0,
    explanation: 'Low agreement means the criterion is ambiguous. Aligning a judge to inconsistent labels just copies the confusion.',
  },
  {
    biteId: 'ai-engineering:human-feedback',
    question: "Why can't reviewers in a multi-reviewer annotation queue see each other's scores?",
    options: [
      'To reduce storage cost for feedback records',
      'Because pairwise queues only allow a single reviewer',
      'Because feedback configs forbid duplicate keys on one run',
      'To keep labels independent',
    ],
    answerIndex: 3,
    explanation: 'Hidden scores prevent anchoring, so agreement between reviewers is a real signal of rubric clarity.',
  },

  // ===== AI Engineering: Evals in CI with Vitest =====
  {
    biteId: 'ai-engineering:evals-in-ci',
    question: 'Which assertion is most appropriate for an integration test against a real model?',
    options: ['The reply text equals a fixed string', 'Latency is below 200 ms on every run', 'The token count matches the last run', 'The reply contains a get_weather tool call'],
    answerIndex: 3,
    explanation: 'Integration tests should check structure, such as a tool call or message type, because exact content varies between runs.',
  },
  {
    biteId: 'ai-engineering:evals-in-ci',
    question: 'Which check should fail the build outright?',
    options: ['The output is not valid JSON', 'The judge score fell by 1%', 'The wording differs from last week', 'One answer is longer than usual'],
    answerIndex: 0,
    explanation: 'Deterministic checks give the same result every time. Judge scores vary, so compare their average to a baseline.',
  },
  {
    biteId: 'ai-engineering:evals-in-ci',
    question: 'What should you compare a pull request eval score with?',
    options: ['A perfect score of 1.0', 'The score of a public benchmark', 'The latest main-branch run', 'The best score ever recorded'],
    answerIndex: 2,
    explanation: 'The latest main-branch run shows whether this change made things worse, beyond normal noise.',
  },

  // ===== AI Engineering: LangSmith Tracing Deep Dive =====
  {
    biteId: 'ai-engineering:langsmith-tracing',
    question: 'You must never trace requests from one tenant. Which option fits?',
    options: ['A 10% sampling rate', 'Hiding outputs but keeping timing', 'An anonymizer regex for that tenant', 'A rule that turns tracing off for that tenant'],
    answerIndex: 3,
    explanation: 'A rule per tenant is deterministic. Sampling is random, and hiding outputs still records that the request happened.',
  },
  {
    biteId: 'ai-engineering:langsmith-tracing',
    question: 'What groups several traces into one conversation thread?',
    options: ['Sending them to one project', 'Tagging them with the same string', 'A shared thread_id metadata value', 'Running them inside one traceable'],
    answerIndex: 2,
    explanation: 'Threads are built from a session_id or thread_id metadata key that must be on every run, including child runs.',
  },
  {
    biteId: 'ai-engineering:langsmith-tracing',
    question: 'Why label every run with the prompt version and git commit?',
    options: ['It makes model calls cheaper', 'It is required to create a trace', 'It hides personal data', 'It ties a quality drop to a release'],
    answerIndex: 3,
    explanation: 'With those labels you can compare versions and find which release caused a change.',
  },

  // ===== AI Engineering: Production Monitoring: Dashboards, Alerts & Online Evaluators =====
  {
    biteId: 'ai-engineering:production-monitoring',
    question: 'What is the main lever for controlling the cost of an online LLM-as-judge evaluator?',
    options: ['Disabling backfill', 'Using a pairwise queue', 'Extending trace retention', 'Setting a sampling rate'],
    answerIndex: 3,
    explanation: 'Sampling scores a fraction of matching traces; filters narrow it further to interesting traces.',
  },
  {
    biteId: 'ai-engineering:production-monitoring',
    question: 'Which of these is an automation rule action?',
    options: ['Add the trace to an annotation queue', 'Roll back the production prompt', 'Retry the failed run', 'Change the model provider'],
    answerIndex: 0,
    explanation: 'Rules can add to a dataset or annotation queue, call a webhook, run an evaluator, trigger an alert or extend retention.',
  },
  {
    biteId: 'ai-engineering:production-monitoring',
    question: 'Why do evaluators on live traffic work differently from offline evals?',
    options: ['Live traffic has no reference answers', 'Live traffic cannot be sampled', 'Judges cannot read real user text', 'Code checks only run offline'],
    answerIndex: 0,
    explanation: 'Nobody has written the correct answer for a live request, so online checks use code rules or a reference-free judge.',
  },

  // ===== AI Engineering: Prompt & Context Hub =====

  // ===== AI Engineering: Agent Server: Assistants, Threads & Runs =====

  // ===== AI Engineering: Double Texting =====

  // ===== AI Engineering: Auth, Isolation & Deployment Options =====

  // ===== AI Engineering: Agent UIs: Streaming, HITL & Generative UI =====

  // ===== System Design: Ad Click Aggregator =====
  {
    biteId: 'system-design:q-ad-click',
    question: 'Why should the ad click aggregator use event-time rather than processing-time windows?',
    options: ['Event time is faster to compute', 'Flink does not support processing time', 'It removes the need for a stream', 'Late clicks land in the right minute'],
    answerIndex: 3,
    explanation: 'Event-time windows (with watermarks) put a late click into the correct 1-minute bucket instead of the minute it happened to be processed.',
  },
  {
    biteId: 'system-design:q-ad-click',
    question: 'A single viral ad overloads one partition. What is the standard fix?',
    options: ['Salt the key with a random suffix', 'Sample and drop some of its clicks', 'Move it to a separate database', 'Increase the stream retention'],
    answerIndex: 0,
    explanation: 'Salting the hot key splits the load; the processor strips the suffix so partial counts merge back into one ad.',
  },
  {
    biteId: 'system-design:q-ad-click',
    question: 'How do you avoid double-counting clicks under at-least-once delivery?',
    options: ['Dedupe on a unique request id', 'Switch to at-most-once delivery', 'Count clicks only on the client', 'Disable producer retries'],
    answerIndex: 0,
    explanation: 'Unique ids + dedupe make retries harmless; stream retention (e.g. 7 days) lets you replay missed windows after failures.',
  },
  {
    biteId: 'ai-engineering:llm-internals',
    question: 'What mostly limits the speed of generating output tokens?',
    options: ['Tokenizer speed', 'Memory bandwidth', 'Network bandwidth', 'Vocabulary size'],
    answerIndex: 1,
    explanation: 'Each new token reads all the weights from memory, so decode is limited by memory bandwidth. Prefill is limited by compute.',
  },
  {
    biteId: 'ai-engineering:llm-internals',
    question: 'A server runs out of memory when many users send long prompts. What is the most likely cause?',
    options: ['The tokenizer cache', 'The training data', 'The KV cache', 'The sampling settings'],
    answerIndex: 2,
    explanation: 'The KV cache grows with context length and with the number of active requests, on top of the fixed weights.',
  },
  {
    biteId: 'ai-engineering:llm-internals',
    question: 'Where should you put a timestamp that changes on every request to keep prompt caching useful?',
    options: ['At the start of the system prompt', 'Before the tool definitions', 'In the middle of the documents', 'Near the end of the prompt'],
    answerIndex: 3,
    explanation: 'Caching works on identical prefixes. Anything after the first changed token has to be processed again.',
  },
  {
    biteId: 'ai-engineering:llm-internals',
    question: 'What does continuous batching do?',
    options: ['Lets requests join and leave after every step', 'Waits until every request in the batch is done', 'Runs one request at a time', 'Splits a prompt into several smaller prompts'],
    answerIndex: 0,
    explanation: 'Finished requests leave and new ones enter right away, so the GPU stays busy.',
  },
  {
    biteId: 'ai-engineering:retrieval-metrics',
    question: 'Which metric matters most for the first search stage, before a reranker?',
    options: ['Precision@k', 'MRR', 'Recall@k', 'Faithfulness'],
    answerIndex: 2,
    explanation: 'A reranker can fix the order and remove noise, but it cannot bring back a chunk that was never found.',
  },
  {
    biteId: 'ai-engineering:retrieval-metrics',
    question: 'The first relevant result is at rank 4. What is the reciprocal rank?',
    options: ['0.25', '0.40', '0.75', '4.00'],
    answerIndex: 0,
    explanation: 'Reciprocal rank is 1 divided by the rank of the first relevant result: 1 ÷ 4 = 0.25.',
  },
  {
    biteId: 'ai-engineering:retrieval-metrics',
    question: 'Recall is high but faithfulness is low. Where do you look first?',
    options: ['The embedding model', 'The chunk size', 'The vector index', 'The prompt and the model'],
    answerIndex: 3,
    explanation: 'High recall means the evidence reached the prompt. Low faithfulness means the model did not stick to it.',
  },
  {
    biteId: 'ai-engineering:retrieval-metrics',
    question: 'What can NDCG use that recall@k cannot?',
    options: ['Several queries at once', 'Graded relevance and rank order', 'Documents without labels', 'The final answer text'],
    answerIndex: 1,
    explanation: 'NDCG gives more credit to more relevant results and to higher positions. Recall only counts what was found.',
  },
  {
    biteId: 'ai-engineering:ai-system-design',
    question: 'Where should document permissions be enforced in a company RAG assistant?',
    options: ['In the system prompt', 'In the search filter, before the model', 'In the final answer check only', 'In the chat interface'],
    answerIndex: 1,
    explanation: 'If the model never receives a restricted document, it cannot leak it. Instructions in a prompt can be bypassed.',
  },
  {
    biteId: 'ai-engineering:ai-system-design',
    question: 'Who should decide whether a refund is allowed?',
    options: ['The LLM, using the policy text', 'A second LLM acting as a judge', 'The customer', 'A service that checks the rules in code'],
    answerIndex: 3,
    explanation: 'The model proposes and code decides, so a manipulated model cannot pay out money.',
  },
  {
    biteId: 'ai-engineering:ai-system-design',
    question: 'Only 1% of posts are harmful. Why is accuracy a bad metric?',
    options: ['Flagging nothing would score 99%', 'It is too slow to calculate', 'It needs graded labels', 'It only works for text'],
    answerIndex: 0,
    explanation: 'With rare classes, accuracy hides the misses. Use precision and recall per category.',
  },
  {
    biteId: 'ai-engineering:ai-system-design',
    question: 'What should you establish first in an AI design interview?',
    options: ['The vector database', 'The number of agents', 'What a wrong answer costs', 'The prompt template'],
    answerIndex: 2,
    explanation: 'The cost of an error decides whether you need citations, approval or human review, and so shapes the whole design.',
  },
];
