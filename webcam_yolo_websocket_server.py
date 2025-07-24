import asyncio
import websockets
import cv2
from ultralytics import YOLO
import json
import base64
# import functools  # <--- functools はもう不要なので削除またはコメントアウト

# YOLOv8n (nano) モデルをロード
# 'yolov8n.pt' ファイルがこのPythonファイルと同じフォルダにあることを確認してね
model = YOLO('yolov8n.pt')

# Webカメラを起動
# '0'=内蔵カメラ、'1'=一眼レフ (きみの場合は1が一眼レフだったね！)
cap = cv2.VideoCapture(1)

if not cap.isOpened():
    print("エラー: Webカメラを開けませんでした。")
    print("カメラが接続されているか、他のアプリで使用されていないか確認してください。")
    print("カメラのインデックスを 0, 1, 2 などに変更して再試行してください。")
    exit()

# Webカメラの解像度を取得
cam_width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
cam_height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT)) # <-- ここは正しいスペルになっていることを確認
print(f"Webカメラの解像度: {cam_width}x{cam_height}")

# 背景画像としてWebブラウザに送る解像度 (負荷軽減のため元の解像度より小さくする)
STREAM_WIDTH = 640
STREAM_HEIGHT = int(cam_height * (STREAM_WIDTH / cam_width)) # アスペクト比を維持

print("WebSocketサーバーを起動中...")

# WebSocketサーバーのハンドラー関数
# ここが重要: path 引数を完全に削除し、websocket だけを受け取るようにする
async def detection_handler(websocket): # <--- path 引数を完全に削除する！
    try:
        while True:
            # カメラからフレーム（画像）を1枚ずつ読み込む
            ret, frame = cap.read()
            if not ret:
                print("フレームの読み込みに失敗しました。ストリームを終了します。")
                break

            # --- デバッグ用: ここで読み込んだフレームをPythonのウィンドウに表示する ---
            # このウィンドウで、カメラからの映像が正しく来ているか確認します
            cv2.imshow('Python Camera Feed Check', frame)
            # 'q'キーが押されたらループを抜けるための処理（WebSocketハンドラー内なので注意）
            if cv2.waitKey(1) & 0xFF == ord('q'):
                print("Python Camera Feed Check ウィンドウが閉じられました。")
                break # WebSocket接続も閉じる

            # YOLOモデルを使って人物を検出・追跡 (classes=[0]は「人」だけを検出する設定)
            # persist=True と tracker="bytetrack.yaml" で人物追跡IDを取得する
            results = model.track(frame, persist=True, classes=[0], tracker="bytetrack.yaml")

            person_data = []
            for r in results:
                if r.boxes and r.boxes.id is not None: # 検出された人物がいて、IDがある場合
                    for i, box in enumerate(r.boxes.xywhn): # xywhn: 正規化された中心座標と幅高さ
                        person_id = int(r.boxes.id[i]) # 人物追跡ID
                        x_center_px = float(box[0]) * cam_width
                        y_center_px = float(box[1]) * cam_height
                        
                        # 検出された人物の情報をリストに追加
                        person_data.append({
                            "id": person_id,
                            "x": x_center_px,
                            "y": y_center_px
                        })
            
            # 背景映像の準備
            # フレームをリサイズしてJPEGにエンコードし、Base64文字列に変換
            resized_frame = cv2.resize(frame, (STREAM_WIDTH, STREAM_HEIGHT))
            _, buffer = cv2.imencode('.jpg', resized_frame, [cv2.IMWRITE_JPEG_QUALITY, 80]) # JPEG品質80%
            image_base64 = base64.b64encode(buffer).decode('utf-8')

            # 全てのデータをまとめてWebSocketで送信
            payload = {
                "persons": person_data,
                "image": image_base64,
                "cam_original_width": cam_width,
                "cam_original_height": cam_height
            }
            await websocket.send(json.dumps(payload))

            await asyncio.sleep(0.01)

    except websockets.exceptions.ConnectionClosedOK:
        print("クライアントとの接続が正常に閉じられました。")
    except Exception as e:
        print(f"エラーが発生しました: {e}")
    finally:
        # このハンドラーが終了する際に、cv2.imshowのウィンドウを閉じる
        cv2.destroyAllWindows()
        print("Python Camera Feed Check ウィンドウが閉じられました。")

# メイン関数：WebSocketサーバーの起動と管理を行うよ
async def main():
    # WebSocketサーバーを起動
    # detection_handler を直接渡す（functools.partial は不要）
    server = await websockets.serve(detection_handler, "localhost", 8765) # <--- detection_handler を直接渡す！
    print(f"サーバーは ws://localhost:8765 でリッスンしています...")
    await server.wait_closed()

# プログラムが実行されたときに最初に呼び出される部分だよ
if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\nサーバーを停止します。")
    finally:
        cap.release()
        cv2.destroyAllWindows()