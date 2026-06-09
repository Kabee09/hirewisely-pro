import asyncio
from logging.config import fileConfig
from sqlalchemy.ext.asyncio import create_async_engine
from alembic import context
from app.db.session import Base
from app.models import models  # noqa: import all models
from app.core.config import settings

config = context.config
fileConfig(config.config_file_name)
target_metadata = Base.metadata

def run_migrations_online():
    connectable = create_async_engine(settings.DATABASE_URL)
    async def do_run():
        async with connectable.connect() as connection:
            await connection.run_sync(context.configure, connection=connection, target_metadata=target_metadata)
            async with connection.begin():
                await connection.run_sync(lambda conn: context.run_migrations())
    asyncio.run(do_run())

run_migrations_online()
