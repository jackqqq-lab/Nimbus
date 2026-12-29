// Must be imported before the database connection is made. The share server must never change data.
process.env.PGOPTIONS = "-c default_transaction_read_only=on";
