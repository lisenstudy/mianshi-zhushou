"""统一响应与业务异常"""


def ok(data=None, message: str = "success") -> dict:
    return {"code": 200, "message": message, "data": data}


class ApiError(Exception):
    def __init__(self, code: int, message: str):
        self.code = code
        self.message = message
        super().__init__(message)
