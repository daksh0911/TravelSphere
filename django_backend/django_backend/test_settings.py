from .settings import *  # noqa: F401, F403

# Isolated in-memory SQLite database exclusively for automated Django test execution
DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.sqlite3',
        'NAME': ':memory:',
    }
}
